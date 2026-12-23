package service

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strconv"
	"time"

	"github.com/google/uuid"

	"video-canvas/internal/canvasdoc"
	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/provider"
	"video-canvas/internal/repository"
)

const (
	canvasArchiveTTL        = 15 * time.Minute
	canvasArchiveQueueTTL   = 24 * time.Hour
	canvasArchiveNameOnDisk = "assets.zip"
)

// CanvasArchiveRequest 冻结一次打包提交的素材清单。
type CanvasArchiveRequest struct {
	Key   string              `json:"request_key" binding:"required,uuid"`
	Items []CanvasArchiveItem `json:"items" binding:"required,min=1,max=100,dive"`
}

// CanvasArchiveFailure 是一个素材的打包失败详情。
type CanvasArchiveFailure struct {
	CanvasArchiveItem
	Reason string `json:"reason"`
}

// CanvasArchiveStatus 是一个打包任务的进度和文件结果。
type CanvasArchiveStatus struct {
	Key       string                 `json:"request_key"`
	State     string                 `json:"state"`
	Total     int                    `json:"total"`
	Processed int                    `json:"processed"`
	Included  []CanvasArchiveItem    `json:"included"`
	Failed    []CanvasArchiveFailure `json:"failed"`
	Message   string                 `json:"message,omitempty"`
}

func (s *CanvasShareService) archiveGraph(ctx context.Context, user, canvas, owner uint64) (*shareGraph, error) {
	var row *model.CanvasProject
	var err error
	if user == owner {
		row, err = s.repo.Source(ctx, owner, canvas)
	} else {
		row, err = s.repo.SharedCanvas(ctx, user, canvas)
	}
	if err != nil {
		return nil, canvasShareError(err)
	}
	project := canvasdoc.ProjectShared
	if user == owner {
		project = func(raw []byte, _ func(string) string) ([]byte, error) { return raw, nil }
	}
	_, graph, err := projectedCanvasWith(row, project)
	if err != nil {
		return nil, canvasShareError(err)
	}
	return graph, nil
}

// StartArchive 复核素材范围后启动后台打包。
func (s *CanvasShareService) StartArchive(ctx context.Context, user, canvas uint64, req CanvasArchiveRequest) (CanvasArchiveStatus, error) {
	items := uniqueCanvasArchiveItems(req.Items)
	if len(items) == 0 || len(req.Items) > 100 || uuid.Validate(req.Key) != nil {
		return CanvasArchiveStatus{}, errcode.ErrCanvasPayload.WithText("errors.canvas.archiveFileLimit", "无可打包素材，单包最多支持 100 个文件", nil)
	}
	owner, err := s.repo.ArchiveOwner(ctx, user, canvas)
	if err != nil {
		return CanvasArchiveStatus{}, canvasShareError(err)
	}
	graph, err := s.archiveGraph(ctx, user, canvas, owner)
	if err != nil {
		return CanvasArchiveStatus{}, err
	}
	if s.archiveRepo == nil || s.archiveQueue == nil || s.archiveStore == nil {
		return CanvasArchiveStatus{}, errors.New("选区下载持久化未配置")
	}
	return s.createPersistentArchive(ctx, user, canvas, owner, req.Key, items, graph)
}

func archiveGraphAllows(graph *shareGraph, id uint64) bool {
	ref := graph.assets[id]
	return ref != nil && !ref.coverOnly
}

// LatestArchive 返回当前账号在画布上最近的可恢复下载任务。
func (s *CanvasShareService) LatestArchive(ctx context.Context, user, canvas uint64) (*CanvasArchiveStatus, error) {
	owner, err := s.repo.ArchiveOwner(ctx, user, canvas)
	if err != nil {
		return nil, canvasShareError(err)
	}
	job, err := s.archiveRepo.Latest(ctx, user, canvas, owner)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	status := archiveJobStatus(job)
	if status.State == "expired" {
		return nil, nil
	}
	return &status, nil
}

func (s *CanvasShareService) createPersistentArchive(ctx context.Context, user, canvas, owner uint64, key string, items []CanvasArchiveItem, graph *shareGraph) (CanvasArchiveStatus, error) {
	allowed := make([]string, 0, len(items))
	for _, item := range items {
		asset, _ := strconv.ParseUint(item.AssetID, 10, 64)
		if archiveGraphAllows(graph, asset) {
			allowed = append(allowed, item.AssetID)
		}
	}
	itemsJSON, err := json.Marshal(items)
	if err != nil {
		return CanvasArchiveStatus{}, err
	}
	allowedJSON, err := json.Marshal(allowed)
	if err != nil {
		return CanvasArchiveStatus{}, err
	}
	digestBytes := sha256.Sum256(itemsJSON)
	digest := fmt.Sprintf("%x", digestBytes[:])
	job := &model.CanvasArchiveJob{CanvasID: canvas, UserID: user, OwnerID: owner, RequestKey: key,
		RequestDigest: digest,
		Items:         itemsJSON, AllowedIDs: allowedJSON, Included: []byte("[]"), Failed: []byte("[]"), State: "queued",
		Total: len(items), ExpiresAt: time.Now().Add(canvasArchiveQueueTTL)}
	if err := s.archiveRepo.Create(ctx, job, s.archiveQueue); err != nil {
		if existing, readErr := s.archiveRepo.ByKey(ctx, user, canvas, key); readErr == nil {
			if existing.RequestDigest != digest || existing.OwnerID != owner {
				return CanvasArchiveStatus{}, errcode.ErrCanvasConflict.WithText("errors.canvas.archiveRequestChanged", "相同请求键对应的选区或画布归属已改变，请重新提交", nil)
			}
			return archiveJobStatus(existing), nil
		}
		return CanvasArchiveStatus{}, err
	}
	return archiveJobStatus(job), nil
}

func uniqueCanvasArchiveItems(items []CanvasArchiveItem) []CanvasArchiveItem {
	unique := make([]CanvasArchiveItem, 0, len(items))
	seen := make(map[uint64]bool, len(items))
	for _, item := range items {
		asset, err := strconv.ParseUint(item.AssetID, 10, 64)
		if err != nil || asset == 0 || seen[asset] {
			continue
		}
		seen[asset] = true
		item.AssetID = strconv.FormatUint(asset, 10)
		unique = append(unique, item)
	}
	return unique
}

func buildCanvasArchiveFile(ctx context.Context, items []CanvasArchiveItem, open canvasArchiveOpen, progress func(CanvasArchiveItem, string) error) (string, error) {
	dir, err := os.MkdirTemp("", "canvas-archive-*")
	if err != nil {
		return "", err
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		_ = os.RemoveAll(dir)
		return "", err
	}
	defer root.Close()
	file, err := root.Create(canvasArchiveNameOnDisk)
	if err == nil {
		err = errors.Join(WriteCanvasArchive(ctx, dir, file, items, open, progress), file.Close())
	}
	if err != nil {
		_ = os.RemoveAll(dir)
		return "", err
	}
	return filepath.Join(dir, canvasArchiveNameOnDisk), nil
}

// ArchiveStatus 复核画布权限并返回任务状态。
func (s *CanvasShareService) ArchiveStatus(ctx context.Context, user, canvas uint64, key string) (CanvasArchiveStatus, error) {
	owner, err := s.repo.ArchiveOwner(ctx, user, canvas)
	if err != nil {
		return CanvasArchiveStatus{}, canvasShareError(err)
	}
	job, err := s.archiveRepo.ByKey(ctx, user, canvas, key)
	if err != nil && !errors.Is(err, repository.ErrNotFound) {
		return CanvasArchiveStatus{}, err
	}
	if err != nil || job.OwnerID != owner {
		return CanvasArchiveStatus{Key: key, State: "expired", Included: []CanvasArchiveItem{}, Failed: []CanvasArchiveFailure{}}, nil
	}
	return archiveJobStatus(job), nil
}

// OpenArchive 复核画布权限并打开生成的 ZIP。
func (s *CanvasShareService) OpenArchive(ctx context.Context, user, canvas uint64, key string) (*os.File, error) {
	owner, err := s.repo.ArchiveOwner(ctx, user, canvas)
	if err != nil {
		return nil, canvasShareError(err)
	}
	job, err := s.archiveRepo.ByKey(ctx, user, canvas, key)
	if err != nil && !errors.Is(err, repository.ErrNotFound) {
		return nil, err
	}
	if err != nil || job.OwnerID != owner || job.State != "ready" || job.ArchiveKey == "" || !job.ExpiresAt.After(time.Now()) {
		return nil, errcode.ErrAssetNotFound.WithText("errors.canvas.archiveUnavailable", "下载包不可用或已过期", nil)
	}
	graph, err := s.archiveGraph(ctx, user, canvas, owner)
	if err != nil {
		return nil, err
	}
	if !archiveHasCurrentAccess(graph, job.Included) {
		return nil, errcode.ErrAssetNotFound.WithText("errors.canvas.archiveMediaRemoved", "下载包的素材已不在当前画布中，请重新打包", nil)
	}
	body, err := s.archiveStore.OpenStored(ctx, job.StorageID, job.ArchiveKey)
	if err != nil {
		return nil, errcode.ErrAssetNotFound.WithText("errors.canvas.archiveUnavailable", "下载包不可用或已过期", nil)
	}
	defer body.Close()
	return prepareArchiveDownload(ctx, body)
}

func prepareArchiveDownload(ctx context.Context, body io.Reader) (*os.File, error) {
	file, err := os.CreateTemp("", "canvas-archive-download-*")
	if err != nil {
		return nil, err
	}
	if _, err = io.Copy(file, archiveContextReader{ctx, body}); err == nil {
		_, err = file.Seek(0, io.SeekStart)
	}
	if err != nil {
		_ = file.Close()
		_ = os.Remove(file.Name())
		return nil, err
	}
	return file, nil
}

func archiveHasCurrentAccess(graph *shareGraph, included []byte) bool {
	var items []CanvasArchiveItem
	if json.Unmarshal(included, &items) != nil || len(items) == 0 {
		return false
	}
	for _, item := range items {
		id, err := strconv.ParseUint(item.AssetID, 10, 64)
		if err != nil || !archiveGraphAllows(graph, id) {
			return false
		}
	}
	return true
}

func archiveJobStatus(job *model.CanvasArchiveJob) CanvasArchiveStatus {
	included := []CanvasArchiveItem{}
	failed := []CanvasArchiveFailure{}
	if !job.ExpiresAt.After(time.Now()) {
		return CanvasArchiveStatus{Key: job.RequestKey, State: "expired", Included: included, Failed: failed}
	}
	_ = json.Unmarshal(job.Included, &included)
	_ = json.Unmarshal(job.Failed, &failed)
	return CanvasArchiveStatus{Key: job.RequestKey, State: job.State, Total: job.Total, Processed: job.Processed,
		Included: included, Failed: failed, Message: job.Message}
}

// HandleCanvasArchiveAttempt 领取并执行持久化的选区下载任务。
func (s *CanvasShareService) HandleCanvasArchiveAttempt(ctx context.Context, id uint64, attempt int, final bool) error {
	if s.archiveRepo == nil || s.archiveStore == nil {
		return errors.New("选区下载持久化未配置")
	}
	job, err := s.archiveRepo.Claim(ctx, id, attempt)
	if err != nil || job == nil || job.State != "running" {
		return err
	}
	err = s.runArchiveAttempt(ctx, job)
	if errors.Is(err, repository.ErrRevisionConflict) {
		return nil
	}
	if err != nil && final {
		return s.finishArchiveFailure(context.WithoutCancel(ctx), job, err)
	}
	return err
}

func (s *CanvasShareService) runArchiveAttempt(ctx context.Context, job *model.CanvasArchiveJob) error {
	owner, err := s.repo.ArchiveOwner(ctx, job.UserID, job.CanvasID)
	if errors.Is(err, repository.ErrNotFound) || (err == nil && owner != job.OwnerID) {
		return s.finishArchiveFailure(ctx, job, errcode.ErrCanvasNotFound)
	}
	if err != nil {
		return err
	}
	graph, err := s.archiveGraph(ctx, job.UserID, job.CanvasID, owner)
	if err != nil {
		return err
	}
	var items []CanvasArchiveItem
	var allowed []string
	if err := errors.Join(json.Unmarshal(job.Items, &items), json.Unmarshal(job.AllowedIDs, &allowed)); err != nil {
		return s.finishArchiveFailure(ctx, job, err)
	}
	allowedSet := make(map[uint64]bool, len(allowed))
	for _, value := range allowed {
		asset, parseErr := strconv.ParseUint(value, 10, 64)
		if parseErr == nil && asset != 0 {
			allowedSet[asset] = true
		}
	}
	open := func(openCtx context.Context, asset uint64) (*provider.AssetFile, error) {
		if !allowedSet[asset] || !archiveGraphAllows(graph, asset) {
			return nil, errcode.ErrAssetNotFound
		}
		return s.assets.Open(openCtx, job.OwnerID, asset)
	}
	included := []CanvasArchiveItem{}
	failed := []CanvasArchiveFailure{}
	archive, err := buildCanvasArchiveFile(ctx, items, open, func(item CanvasArchiveItem, reason string) error {
		if reason == "" {
			included = append(included, item)
		} else {
			failed = append(failed, CanvasArchiveFailure{CanvasArchiveItem: item, Reason: reason})
		}
		includedJSON, _ := json.Marshal(included)
		failedJSON, _ := json.Marshal(failed)
		job.Processed = len(included) + len(failed)
		return s.archiveRepo.Progress(ctx, job, job.Processed, includedJSON, failedJSON)
	})
	if err != nil {
		return err
	}
	defer os.RemoveAll(filepath.Dir(archive))
	includedJSON, _ := json.Marshal(included)
	failedJSON, _ := json.Marshal(failed)
	if len(included) == 0 {
		return s.archiveRepo.Finish(ctx, job, "failed", "无法读取选区素材", "", 0, includedJSON, failedJSON, time.Now().Add(canvasArchiveTTL))
	}
	return s.publishArchive(ctx, job, archive, includedJSON, failedJSON)
}

func (s *CanvasShareService) publishArchive(ctx context.Context, job *model.CanvasArchiveJob, archive string, included, failed []byte) error {
	root, err := os.OpenRoot(filepath.Dir(archive))
	if err != nil {
		return err
	}
	defer root.Close()
	file, err := root.Open(canvasArchiveNameOnDisk)
	if err != nil {
		return err
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		return err
	}
	key := fmt.Sprintf("%s%d/%d/%d-%s.zip", model.CanvasArchiveObjectPrefix, job.UserID, job.ID, job.Attempt, uuid.NewString())
	storageID, archiveKey, err := s.archiveStore.StoreArchive(ctx, key, file, info.Size())
	if err != nil {
		return err
	}
	err = s.archiveRepo.Finish(ctx, job, "ready", "", archiveKey, storageID, included, failed, time.Now().Add(canvasArchiveTTL))
	if err != nil {
		// 状态没写成功（版本冲突、数据库故障、上下文被取消）时没有任何记录指向这个 ZIP，
		// 留着只会变成回收不了的孤儿；队列重试会重新打一份。取消时用脱离取消的上下文才删得掉。
		cleanupCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second)
		defer cancel()
		return errors.Join(err, s.archiveStore.DeleteStored(cleanupCtx, storageID, archiveKey))
	}
	return nil
}

func (s *CanvasShareService) finishArchiveFailure(ctx context.Context, job *model.CanvasArchiveJob, cause error) error {
	message := "打包未完成，请重新提交"
	if errors.Is(cause, errcode.ErrCanvasNotFound) {
		message = "画布已不可访问"
	}
	return s.archiveRepo.Finish(ctx, job, "failed", message, "", 0, []byte("[]"), []byte("[]"), time.Now().Add(canvasArchiveTTL))
}

// CleanupCanvasArchives 回收过期的 ZIP 和任务收据。
func (s *CanvasShareService) CleanupCanvasArchives(ctx context.Context) error {
	jobs, err := s.archiveRepo.Expired(ctx)
	if err != nil {
		return err
	}
	for _, job := range jobs {
		if job.ArchiveKey != "" {
			if removeErr := s.archiveStore.DeleteStored(ctx, job.StorageID, job.ArchiveKey); removeErr != nil {
				err = errors.Join(err, removeErr)
				continue
			}
		}
		err = errors.Join(err, s.archiveRepo.DeleteExpired(ctx, job.ID))
	}
	return err
}
