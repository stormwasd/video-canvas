package service

import (
	"context"
	"errors"
	"strconv"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/provider"
	"video-canvas/internal/provider/modelcfg"
)

// GenerationFilingCheck 描述目标渠道和本次请求的逐图检查。
type GenerationFilingCheck struct {
	Supported bool                  `json:"supported"`
	Channel   string                `json:"channel"`
	Site      string                `json:"site"`
	Images    []GenerationFilingRow `json:"images"`
}

// GenerationFilingRow 是一张图在当前渠道的备案状态。
type GenerationFilingRow struct {
	AssetID uint64 `json:"asset_id,string"`
	State   string `json:"state"`
}

// CheckGenerationFiling 只读核对模型已发布渠道及当前账号的备案。
func (s *GenerationTaskService) CheckGenerationFiling(ctx context.Context, userID uint64, modelKey string, raw []string) (*GenerationFilingCheck, error) {
	ids, err := filingImageIDs(raw)
	if err != nil {
		return nil, err
	}
	snap, err := s.registry.Snapshot(ctx, modelKey)
	if errors.Is(err, provider.ErrModelUnavailable) {
		return nil, errcode.ErrModelUnavailable
	}
	if err != nil {
		return nil, err
	}
	return s.generationFiling(ctx, userID, snap, ids)
}

// FilingSupportedModels 返回给定模型 key 里生成时会走备案引用的那些，供模型清单标注 supports_filing。
// 规则与 CheckGenerationFiling 的 supported 完全一致：同一个冻结模型快照、同一个渠道探测。
// 单个模型读不到快照或探测失败时按不支持处理，不让整张清单失败。
func (s *GenerationTaskService) FilingSupportedModels(ctx context.Context, userID uint64, keys []string) map[string]bool {
	out := make(map[string]bool, len(keys))
	for _, key := range keys {
		snap, err := s.registry.Snapshot(ctx, key)
		if err != nil {
			continue
		}
		check, err := s.generationFiling(ctx, userID, snap, nil)
		if err != nil {
			continue
		}
		out[key] = check.Supported
	}
	return out
}

func filingImageIDs(raw []string) ([]uint64, error) {
	if len(raw) > model.MaxFilingBatchSize {
		return nil, errcode.ErrInvalidParams.WithText("errors.task.filingAsset", "备案参考图必须使用有效的素材 ID", nil)
	}
	ids := make([]uint64, 0, len(raw))
	seen := make(map[uint64]bool, len(raw))
	for _, value := range raw {
		id, err := strconv.ParseUint(value, 10, 64)
		if err != nil || id == 0 {
			return nil, errcode.ErrInvalidParams.WithText("errors.task.filingAsset", "备案参考图必须使用有效的素材 ID", nil)
		}
		if !seen[id] {
			ids = append(ids, id)
			seen[id] = true
		}
	}
	return ids, nil
}

func (s *GenerationTaskService) generationFiling(ctx context.Context, userID uint64, snap *provider.Snapshot, ids []uint64) (*GenerationFilingCheck, error) {
	check := &GenerationFilingCheck{Channel: snap.Channel.Key, Images: make([]GenerationFilingRow, 0, len(ids))}
	if s.filedAssets == nil || !supportsGenerationFiling(snap) {
		return check, nil
	}
	check.Site = provider.FilingSiteFor(snap.Channel.BaseURL).Name
	_, state, err := s.filedAssets.StrictFiledAsset(ctx, userID, 0, snap.Channel)
	if err != nil || state == provider.FilingChannelUnsupported {
		return check, err
	}
	check.Supported = true
	for _, id := range ids {
		state, err := s.generationFilingState(ctx, userID, id, snap.Channel)
		if err != nil {
			return nil, err
		}
		check.Images = append(check.Images, GenerationFilingRow{AssetID: id, State: state})
	}
	return check, nil
}

func supportsGenerationFiling(snap *provider.Snapshot) bool {
	return snap.Model.Kind == model.KindVideo && snap.Channel.PluginKey == "doubao-video" &&
		snap.Channel.Settings["as"] != "base64" && provider.IsOfficialFilingHost(snap.Channel.BaseURL)
}

func (s *GenerationTaskService) generationFilingState(ctx context.Context, userID, assetID uint64, channel provider.ChannelSnapshot) (string, error) {
	asset, err := s.assets.Get(ctx, userID, assetID)
	if errors.Is(err, provider.ErrAssetNotFound) || err == nil && (asset.UserID != userID || asset.Kind != model.KindImage) {
		return provider.FilingAssetUnavailable, nil
	}
	if err != nil {
		return "", err
	}
	_, state, err := s.filedAssets.StrictFiledAsset(ctx, userID, assetID, channel)
	return state, err
}

func (s *GenerationTaskService) requireGenerationFiling(ctx context.Context, userID uint64, snap *provider.Snapshot, input map[string]any, raw []string) (*provider.Snapshot, error) {
	if len(raw) == 0 {
		return snap, nil
	}
	ids, err := filingImageIDs(raw)
	if err != nil {
		return nil, err
	}
	inputs := make(map[uint64]bool)
	for _, ref := range modelcfg.MediaRefs(input) {
		if ref.Kind == model.KindImage {
			inputs[ref.ID] = true
		}
	}
	for _, id := range ids {
		if !inputs[id] {
			return nil, errcode.ErrTaskInput.WithText("errors.task.filingReference", "要求备案的图片必须是本次生成使用的参考图", nil)
		}
	}
	check, err := s.generationFiling(ctx, userID, snap, ids)
	if err != nil {
		return nil, err
	}
	if !check.Supported {
		return nil, errcode.ErrGenerationFilingRequired.WithData(check)
	}
	for _, image := range check.Images {
		if image.State != provider.FilingAssetActive {
			return nil, errcode.ErrGenerationFilingRequired.WithData(check)
		}
	}
	frozen := *snap
	frozen.RequiredFiledImageIDs = ids
	return &frozen, nil
}
