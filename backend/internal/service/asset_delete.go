package service

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strconv"

	"video-canvas/internal/canvasdoc"
	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/pkg/idcodec"
	"video-canvas/internal/repository"
)

// References 返回当前用户可读音频素材在未删除画布和短剧片段中的全部活跃引用及快照 token。
func (s *AssetService) References(ctx context.Context, userID, id uint64) (*model.AssetReferenceListView, error) {
	// 1. 当前用户的上传/生成音频与官方音频可查询；他人素材统一按不存在处理。
	asset, err := s.loadReferenceAudio(ctx, userID, id)
	if err != nil {
		return nil, err
	}
	// 2. 汇总普通/协作画布和当前短剧片段中的可解析位置，并返回绑定该快照的 token。
	refs, err := s.audioReferences(ctx, userID, asset.ID)
	if err != nil {
		return nil, err
	}
	return assetReferenceList(userID, asset.ID, refs), nil
}

// Delete 删除当前用户上传的音频素材。存在引用时必须提交与最新完整引用快照匹配的 token。
// 对象删除成功后才在一个数据库事务中清素材行和资产库归属，失败时保留素材行供安全重试。
func (s *AssetService) Delete(ctx context.Context, userID, id uint64, confirmationToken string) error {
	// 1. 只允许当前用户上传音频，官方音色、生成产物、非音频和他人素材统一按不存在处理。
	asset, err := s.loadDeletableAudio(ctx, userID, id)
	if err != nil {
		return err
	}
	// 2. 对象存储操作前重新扫描；引用变化会返回最新列表和 token，要求用户重新确认。
	refs, err := s.audioReferences(ctx, userID, asset.ID)
	if err != nil {
		return err
	}
	if len(refs) > 0 && confirmationToken != referenceConfirmationToken(userID, asset.ID, refs) {
		return assetReferenceConflict(userID, asset.ID, refs)
	}
	// 3. 清掉该对象的 /files 签名地址缓存，再删对象；对象已被直接请求拿到的 URL 无法由本服务撤销。
	s.redirects.delete(assetRedirectCacheKey(asset.StorageID, asset.StorageKey))
	h, err := s.stores.Get(ctx, asset.StorageID)
	if err != nil {
		return errcode.ErrAssetDeleteFailed
	}
	if err := h.Storage.Delete(ctx, asset.StorageKey); err != nil {
		return errcode.ErrAssetDeleteFailed
	}
	// 4. 先删对象、后在 repository 事务中删素材与库归属；失败时行仍在，重复删除对象按 storage 语义幂等。
	if err := s.repo.DeleteOwned(ctx, userID, asset.ID); err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return errcode.ErrAssetNotFound
		}
		return err
	}
	// 5. 再次失效缓存，覆盖删除期间已进入 ResolveFile 的请求；已签给浏览器的远端地址仍到期前有效。
	s.redirects.delete(assetRedirectCacheKey(asset.StorageID, asset.StorageKey))
	return nil
}

// AudioAvailability 返回当前用户不能读取的音色 ID；只允许自有素材和官方音色，且不暴露素材归属。
func (s *AssetService) AudioAvailability(ctx context.Context, userID uint64, ids []uint64) (*model.AssetAudioAvailabilityView, error) {
	// 1. 限定请求体规模并去重，避免重复查询和过大的批量请求。
	if len(ids) > MaxAudioAvailabilityIDs {
		return nil, errcode.ErrInvalidParams.WithText("errors.asset.voiceLimit", "每次最多查询 200 个音色", nil)
	}
	unique := make([]uint64, 0, len(ids))
	seen := make(map[uint64]bool, len(ids))
	for _, id := range ids {
		if id == 0 {
			return nil, errcode.ErrInvalidParams.WithText("errors.asset.voiceID", "音色 ID 必须大于 0", nil)
		}
		if !seen[id] {
			seen[id] = true
			unique = append(unique, id)
		}
	}
	// 2. 仓储只返回本人和官方音频的 ID；将请求里未命中的项作为不可用结果，不返回归属。
	available, err := s.repo.ListAudioAvailableForUser(ctx, userID, unique)
	if err != nil {
		return nil, err
	}
	allowed := make(map[uint64]bool, len(available))
	for _, id := range available {
		allowed[id] = true
	}
	unavailable := make([]uint64, 0)
	for _, id := range unique {
		if !allowed[id] {
			unavailable = append(unavailable, id)
		}
	}
	sort.Slice(unavailable, func(i, j int) bool { return unavailable[i] < unavailable[j] })
	return &model.AssetAudioAvailabilityView{UnavailableIDs: unavailable}, nil
}

// MaxAudioAvailabilityIDs 是单次批量可读状态查询的 ID 上限。
const MaxAudioAvailabilityIDs = 200

// loadDeletableAudio 只读取当前用户上传的音频；不符合来源、类型或归属统一返回素材不存在。
func (s *AssetService) loadDeletableAudio(ctx context.Context, userID, id uint64) (*model.Asset, error) {
	asset, err := s.repo.GetByID(ctx, userID, id)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, errcode.ErrAssetNotFound
	}
	if err != nil {
		return nil, err
	}
	if asset.Source != model.AssetSourceUpload || asset.Kind != "audio" {
		return nil, errcode.ErrAssetNotFound
	}
	return asset, nil
}

// loadReferenceAudio 读取当前用户自有音频或 user_id=0 的官方音频，不暴露其他用户的素材存在性。
func (s *AssetService) loadReferenceAudio(ctx context.Context, userID, id uint64) (*model.Asset, error) {
	asset, err := s.repo.GetByID(ctx, userID, id)
	if err == nil {
		if asset.Kind == "audio" {
			return asset, nil
		}
		return nil, errcode.ErrAssetNotFound
	}
	if !errors.Is(err, repository.ErrNotFound) {
		return nil, err
	}
	asset, err = s.repo.GetByIDAnyUser(ctx, id)
	if errors.Is(err, repository.ErrNotFound) || (err == nil && (asset.Source != model.AssetSourceOfficial || asset.UserID != 0)) {
		return nil, errcode.ErrAssetNotFound
	}
	if err != nil {
		return nil, err
	}
	if asset.Kind != "audio" {
		return nil, errcode.ErrAssetNotFound
	}
	return asset, nil
}

// audioReferences 扫描当前画布和存活短剧片段，并按所有可见定位字段稳定排序。
func (s *AssetService) audioReferences(ctx context.Context, userID, assetID uint64) ([]model.AssetReferenceView, error) {
	if s.assetReferences == nil {
		return nil, errcode.ErrAssetDeleteFailed
	}
	assetIDText := strconv.FormatUint(assetID, 10)
	rows, err := s.assetReferences.CanvasesUsingAssetReferences(ctx, userID, []string{assetIDText})
	if err != nil {
		return nil, err
	}
	refs := make([]model.AssetReferenceView, 0)
	for _, row := range rows {
		uses, err := canvasdoc.AudioReferenceUses(row.Payload, assetIDText)
		if err != nil {
			return nil, err
		}
		for _, use := range uses {
			refs = append(refs, model.AssetReferenceView{
				AssetID: assetID, Type: use.Type, CanvasID: encodeAssetCanvasID(row.ID), CanvasTitle: row.Title,
				NodeID: use.NodeID, NodeName: use.NodeName, EpisodeNo: use.EpisodeNo, ShotNo: use.ShotNo,
			})
		}
	}
	if err := s.appendDramaAudioReferences(ctx, userID, assetID, assetIDText, &refs); err != nil {
		return nil, err
	}
	sortAssetReferences(refs)
	return refs, nil
}

// appendDramaAudioReferences 解析本人存活片段的原稿与适配稿，并用对应当前画布图解析节点 ID。
func (s *AssetService) appendDramaAudioReferences(ctx context.Context, userID, assetID uint64, assetIDText string, refs *[]model.AssetReferenceView) error {
	if s.dramaAssetReferences == nil {
		return nil
	}
	if s.referenceCanvases == nil {
		return errcode.ErrAssetDeleteFailed
	}
	segments, err := s.dramaAssetReferences.AudioSegmentReferences(ctx, userID)
	if err != nil {
		return err
	}
	canvasIDs := uniqueDramaCanvasIDs(segments)
	canvases, err := s.referenceCanvases.CanvasesByIDs(ctx, userID, canvasIDs)
	if err != nil {
		return err
	}
	payloads := make(map[uint64]model.CanvasPayloadRow, len(canvases))
	for i := range canvases {
		payloads[canvases[i].ID] = canvases[i]
	}
	for i := range segments {
		canvas, ok := payloads[segments[i].CanvasID]
		if !ok {
			continue
		}
		if err := appendSegmentPromptReferences(refs, &segments[i], canvas, assetID, assetIDText); err != nil {
			return err
		}
	}
	return nil
}

// uniqueDramaCanvasIDs 按首次出现顺序去重片段所属画布 ID。
func uniqueDramaCanvasIDs(rows []model.DramaSegmentReferenceRow) []uint64 {
	seen := make(map[uint64]bool, len(rows))
	ids := make([]uint64, 0, len(rows))
	for i := range rows {
		if !seen[rows[i].CanvasID] {
			seen[rows[i].CanvasID] = true
			ids = append(ids, rows[i].CanvasID)
		}
	}
	return ids
}

// appendSegmentPromptReferences 将片段原稿和 h3/generic 适配稿中的真实音频节点引用逐条加入影响列表。
func appendSegmentPromptReferences(refs *[]model.AssetReferenceView, segment *model.DramaSegmentReferenceRow, canvas model.CanvasPayloadRow, assetID uint64, assetIDText string) error {
	appendPrompt := func(prompt, source, format string) error {
		uses, err := canvasdoc.AudioPromptReferences(canvas.Payload, prompt, assetIDText)
		if err != nil {
			return err
		}
		for _, use := range uses {
			name := use.NodeName
			if name == "" {
				name = use.MentionedName
			}
			*refs = append(*refs, model.AssetReferenceView{
				AssetID: assetID, Type: "drama_segment_audio", CanvasID: encodeAssetCanvasID(canvas.ID), CanvasTitle: canvas.Title,
				NodeID: use.NodeID, NodeName: name, EpisodeNo: segment.EpisodeNo, SegmentID: idcodec.Encode(segment.SegmentID),
				SegmentNo: segment.SegmentNo, ShotNo: use.ShotNo, PromptSource: source, PromptFormat: format,
			})
		}
		return nil
	}
	if err := appendPrompt(segment.Prompt, "segment_prompt", "seedance"); err != nil {
		return err
	}
	if len(segment.Adaptations) == 0 {
		return nil
	}
	var adaptations map[string]model.DramaSegmentAdaptation
	if err := json.Unmarshal(segment.Adaptations, &adaptations); err != nil {
		return fmt.Errorf("解析短剧片段转写稿失败：%w", err)
	}
	for _, format := range []string{"generic", "h3"} {
		adaptation, ok := adaptations[format]
		if !ok || adaptation.Prompt == "" {
			continue
		}
		if err := appendPrompt(adaptation.Prompt, "segment_adaptation", format); err != nil {
			return err
		}
	}
	return nil
}

// sortAssetReferences 按整个 JSON 视图排序，保证同一引用快照产生稳定列表与 token。
func sortAssetReferences(refs []model.AssetReferenceView) {
	keys := make(map[model.AssetReferenceView]string, len(refs))
	for i := range refs {
		encoded, _ := json.Marshal(refs[i])
		keys[refs[i]] = string(encoded)
	}
	sort.Slice(refs, func(i, j int) bool { return keys[refs[i]] < keys[refs[j]] })
}

// assetReferenceList 组装影响列表并生成绑定用户、素材和当前引用快照的 token。
func assetReferenceList(userID, assetID uint64, refs []model.AssetReferenceView) *model.AssetReferenceListView {
	sortAssetReferences(refs)
	return &model.AssetReferenceListView{Items: refs, ConfirmationToken: referenceConfirmationToken(userID, assetID, refs)}
}

// referenceConfirmationToken 对稳定排序后的完整引用结构、用户 ID 和素材 ID 计算 SHA-256 摘要。
func referenceConfirmationToken(userID, assetID uint64, refs []model.AssetReferenceView) string {
	payload, _ := json.Marshal(struct {
		UserID  uint64                     `json:"user_id"`
		AssetID uint64                     `json:"asset_id"`
		Items   []model.AssetReferenceView `json:"items"`
	}{UserID: userID, AssetID: assetID, Items: refs})
	digest := sha256.Sum256(payload)
	return hex.EncodeToString(digest[:])
}

// encodeAssetCanvasID 以项目对外 ID 编码规则隐藏画布数据库主键。
func encodeAssetCanvasID(id uint64) string { return idcodec.Encode(id) }

// assetReferenceConflict 返回最新的影响列表与 token，供用户重新确认。
func assetReferenceConflict(userID, assetID uint64, refs []model.AssetReferenceView) error {
	return errcode.ErrAssetDeleteConflict.WithData(assetReferenceList(userID, assetID, refs))
}
