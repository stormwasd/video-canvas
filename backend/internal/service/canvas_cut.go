package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/png"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"video-canvas/internal/drama"
	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/pkg/videoframe"
	"video-canvas/internal/provider"
	"video-canvas/internal/repository"
)

// CanvasCutQueue 提交和读取当前用户的画布剪辑任务。
type CanvasCutQueue interface {
	SubmitCutExport(context.Context, uint64, uint64, string, json.RawMessage) (string, error)
	CutExportStatus(context.Context, uint64, uint64, string) (*model.CanvasCutExportStatus, error)
}

type canvasCutProjects interface {
	GetByID(context.Context, uint64, uint64) (*model.CanvasProject, error)
}

type canvasCutAssets interface {
	composeAssetOpener
	Get(context.Context, uint64, uint64) (*model.Asset, error)
	PrepareDramaVideo(context.Context, uint64, string) (*model.Asset, error)
	DiscardCopies(context.Context, []*model.Asset)
	// ScheduleVariants 在素材行提交后安排封面 / 缩略图的异步预生成。
	ScheduleVariants(context.Context, *model.Asset)
}

type canvasCutAssetWriter interface {
	Create(context.Context, *model.Asset) error
}

// CanvasCutService 将画布的多轨时间线合成为可引用的视频素材。
type CanvasCutService struct {
	canvases canvasCutProjects
	assets   canvasCutAssets
	writer   canvasCutAssetWriter
	composer DramaVideoComposer
}

// NewCanvasCutService 组装画布剪辑导出服务。
func NewCanvasCutService(canvases canvasCutProjects, assets canvasCutAssets, writer canvasCutAssetWriter, composer DramaVideoComposer) *CanvasCutService {
	return &CanvasCutService{canvases: canvases, assets: assets, writer: writer, composer: composer}
}

// Submit 校验归属、素材和剪辑范围，合成从已校验的快照开始。
func (s *CanvasCutService) Submit(ctx context.Context, q CanvasCutQueue, userID, canvasID uint64, req model.CanvasCutExportReq) (string, error) {
	// 1. 画布只允许所有者导出。
	if _, err := s.canvases.GetByID(ctx, userID, canvasID); err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return "", errcode.ErrCanvasNotFound
		}
		return "", err
	}
	// 2. 校验并规范化时间线；队列中不保存未识别的数据。
	tracks, err := s.cutTracks(ctx, userID, req.Tracks)
	if err != nil {
		return "", err
	}
	raw, err := json.Marshal(tracks)
	if err != nil {
		return "", err
	}
	// 3. 入队后立即返回，编码交给 worker。
	return q.SubmitCutExport(ctx, userID, canvasID, req.NodeID, raw)
}

// cutTracks 过滤空字幕，校验同轨不重叠、素材归属与时间范围。
func (s *CanvasCutService) cutTracks(ctx context.Context, userID uint64, raw json.RawMessage) ([]drama.Track, error) {
	var tracks []drama.Track
	if len(raw) > 256<<10 || json.Unmarshal(raw, &tracks) != nil || len(tracks) > 1+drama.MaxOverlayTracks+drama.MaxAudioTracks+drama.MaxTextTracks {
		return nil, errcode.ErrInvalidParams.WithText("errors.canvas.badTimeline", "时间线格式不合法", nil)
	}
	assets, err := s.cutAssetMeta(ctx, userID, tracks)
	if err != nil {
		return nil, err
	}
	tracks = drama.NormalizeTracks(tracks)
	if err := drama.ValidateTimeline(tracks, nil, assets); err != nil {
		return nil, errcode.ErrInvalidParams.WithMsg(err.Error())
	}
	if len(tracks[drama.MainTrack(tracks)].Clips) == 0 && freezeTracks(tracks, nil).empty() {
		return nil, errcode.ErrInvalidParams.WithText("errors.canvas.emptyTimeline", "时间线没有可导出的内容", nil)
	}
	return tracks, nil
}

// cutAssetMeta 只解析当前用户的素材，避免客户端指定读取地址。
func (s *CanvasCutService) cutAssetMeta(ctx context.Context, userID uint64, tracks []drama.Track) (map[uint64]drama.TimelineAsset, error) {
	ids, err := cutAssetIDs(tracks)
	if err != nil {
		return nil, err
	}
	assets := make(map[uint64]drama.TimelineAsset, len(ids))
	for _, id := range ids {
		if _, exists := assets[id]; exists {
			continue
		}
		asset, err := s.assets.Get(ctx, userID, id)
		if errors.Is(err, provider.ErrAssetNotFound) || (err == nil && asset.UserID != userID) {
			return nil, errcode.ErrAssetNotFound
		}
		if err != nil {
			return nil, err
		}
		assets[id] = drama.TimelineAsset{Media: asset.Kind, DurationMS: asset.DurationMs}
	}
	return assets, nil
}

// cutAssetIDs 过滤空字幕并收集素材引用，限制输入规模后才访问存储。
func cutAssetIDs(tracks []drama.Track) ([]uint64, error) {
	var ids []uint64
	total := 0
	for i, tr := range tracks {
		total += len(tr.Clips)
		if len(tr.Clips) > drama.MaxClipsPerTrack || total > drama.MaxClipsTotal {
			return nil, errcode.ErrInvalidParams.WithText("errors.canvas.tooManyClips", "时间线片段过多", nil)
		}
		clips := tr.Clips[:0]
		for _, clip := range tr.Clips {
			if omitCutExportClip(tr, clip) {
				continue
			}
			clips = append(clips, clip)
			if clip.Kind == drama.ClipAsset {
				ids = append(ids, clip.AssetID)
			}
		}
		tracks[i].Clips = clips
	}
	return ids, nil
}

func omitCutExportClip(track drama.Track, clip drama.TimelineClip) bool {
	switch track.Kind {
	case drama.TrackOverlay:
		return track.Hidden
	case drama.TrackText:
		return track.Hidden || (clip.Kind == drama.ClipText && strings.TrimSpace(clip.Text) == "")
	case drama.TrackAudio:
		return track.Muted || clip.Muted || clip.Volume == 0
	default:
		return false
	}
}

// RenderCutExport 下载时间线引用的素材、渲染 MP4 并登记到当前用户的素材存储。
func (s *CanvasCutService) RenderCutExport(ctx context.Context, userID uint64, raw json.RawMessage) (string, error) {
	// 1. 从队列读取预先校验的快照；临时文件只保留到本次运行结束。
	var tracks []drama.Track
	if err := json.Unmarshal(raw, &tracks); err != nil {
		return "", err
	}
	dir, err := os.MkdirTemp("", "vc-cut-export-*")
	if err != nil {
		return "", err
	}
	defer func() { _ = os.RemoveAll(dir) }()
	// 2. 只下载使用的素材，沿用短剧合成器处理全部轨道。
	plan, err := s.cutPlan(ctx, userID, dir, tracks)
	if err != nil {
		return "", err
	}
	dst := filepath.Join(dir, "cut.mp4")
	if err = s.composer.ComposeTimeline(ctx, plan, "16:9", dst); err != nil {
		return "", err
	}
	// 3. 登记成片；数据库写失败时回收未登记的对象。
	asset, err := s.assets.PrepareDramaVideo(ctx, userID, dst)
	if err != nil {
		return "", err
	}
	if err = s.writer.Create(ctx, asset); err != nil {
		s.assets.DiscardCopies(ctx, []*model.Asset{asset})
		return "", err
	}
	s.assets.ScheduleVariants(ctx, asset)
	return strconv.FormatUint(asset.ID, 10), nil
}

// cutPlan 冻结附属轨，主轨按片段顺序拼接，重复素材只下载一次。
func (s *CanvasCutService) cutPlan(ctx context.Context, userID uint64, dir string, tracks []drama.Track) (videoframe.ComposePlan, error) {
	tr := tracks[drama.MainTrack(tracks)]
	attached := freezeTracks(tracks, nil)
	sources := make(map[uint64]string)
	fetch := func(id uint64, media string) error {
		if _, ok := sources[id]; ok {
			return nil
		}
		path := filepath.Join(dir, fmt.Sprintf("asset-%d", id))
		if err := downloadComposeAsset(ctx, s.assets, userID, id, media, path); err != nil {
			return err
		}
		sources[id] = path
		return nil
	}
	main := make([]videoframe.ComposeClip, 0, len(tr.Clips))
	for _, clip := range tr.Clips {
		if err := fetch(clip.AssetID, clip.Media); err != nil {
			return videoframe.ComposePlan{}, err
		}
		main = append(main, videoframe.ComposeClip{Path: sources[clip.AssetID], Image: clip.Media == drama.MediaImage, InMS: clip.InMS, OutMS: clip.OutMS, Muted: tr.Muted || clip.Muted || clip.Volume == 0, Volume: clip.Volume, FadeInMS: clip.FadeInMS, FadeOutMS: clip.FadeOutMS})
	}
	if len(main) == 0 {
		background, err := cutBlackClip(dir)
		if err != nil {
			return videoframe.ComposePlan{}, err
		}
		main = append(main, background)
	}
	if err := fetchCutAttached(attached, fetch); err != nil {
		return videoframe.ComposePlan{}, err
	}
	return attached.planOf(main, sources), nil
}

func fetchCutAttached(tracks *composeTracks, fetch func(uint64, string) error) error {
	if tracks == nil {
		return nil
	}
	for _, clip := range tracks.Overlays {
		if err := fetch(clip.AssetID, clip.Media); err != nil {
			return err
		}
	}
	for _, clip := range tracks.Audios {
		if err := fetch(clip.AssetID, drama.MediaAudio); err != nil {
			return err
		}
	}
	return nil
}

// cutBlackClip 给没有主轨片段的作品提供黑底，合成器按附属轨长度延长画面。
func cutBlackClip(dir string) (videoframe.ComposeClip, error) {
	path := filepath.Join(dir, "black.png")
	f, err := os.Create(path) //nolint:gosec // 服务端临时目录和固定文件名。
	if err != nil {
		return videoframe.ComposeClip{}, err
	}
	err = png.Encode(f, image.NewGray(image.Rect(0, 0, 16, 16)))
	closeErr := f.Close()
	return videoframe.ComposeClip{Path: path, Image: true, OutMS: drama.MinClipMS, Muted: true}, errors.Join(err, closeErr)
}
