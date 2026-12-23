package service

import (
	"context"
	"errors"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/pkg/idcodec"
	"video-canvas/internal/repository"
)

// Generate 固定视频种类并在短剧画布的seg节点创建任务，幂等键沿用HTTP请求头。
// 归属检查事务先结束，再提交任务，避免同步观察者再次锁项目造成死锁。
func (s *DramaSegmentService) Generate(ctx context.Context, userID, sid uint64, key string, req *model.GenerateDramaSegmentReq) (*model.GenerationTaskView, error) {
	// 1. 生成任务统一由既有服务校验模型、输入、积分和并发。
	if req.ModelID == "" || req.Input == nil {
		return nil, errcode.ErrInvalidParams
	}
	var project *model.DramaProject
	err := s.repo.WithTx(ctx, func(tx repository.DramaTx) error {
		p, ep, _, err := lockSegment(ctx, tx, userID, sid)
		if err != nil {
			return err
		}
		if ep.LockedAt == nil {
			return errcode.ErrDramaStepNotReady.WithText("errors.drama.mediaLockedEpisode", "媒体任务只允许已锁定的集", nil)
		}
		jobs, err := tx.Jobs(ctx, p.UserID, p.ID, true)
		if err != nil {
			return err
		}
		if dramaJobsConflict(jobs, &model.DramaJobReq{Step: "segment", Episodes: []int{ep.No}}) {
			return errcode.ErrDramaJobBusy
		}
		project = p
		return nil
	})
	if err != nil {
		return nil, segmentError(err)
	}
	result, err := s.tasks.Create(ctx, userID, key, &model.CreateGenerationTaskReq{
		Kind: model.KindVideo, ModelID: req.ModelID, CanvasID: idcodec.ID(project.CanvasID),
		NodeID: segmentNode(sid), Input: req.Input, EditorPrompt: req.EditorPrompt,
		RequiredFiledImageIDs: req.RequiredFiledImageIDs,
	})
	if err != nil {
		return nil, err
	}
	if result == nil || len(result.Items) != 1 {
		return nil, errors.New("片段任务创建未返回唯一结果")
	}
	item := result.Items[0]
	if item.Error != nil {
		// 单节点接口把生成服务的逐项错误恢复为业务错误，保留HTTP状态与业务码。
		return nil, errcode.New(item.Error.Code, item.Error.Message, item.Error.Status)
	}
	if item.Task == nil {
		return nil, errors.New("片段任务创建结果缺少任务")
	}
	// 同一用户的幂等键可能已用于别的资源，不能把别段任务当成本段生成结果返回。
	if item.Task.NodeID != segmentNode(sid) || item.Task.CanvasProjectID == nil || uint64(*item.Task.CanvasProjectID) != project.CanvasID || item.Task.Kind != model.KindVideo {
		return nil, errcode.ErrInvalidParams.WithText("errors.drama.idempotencyConflict", "Idempotency-Key 已用于其他生成请求", nil)
	}
	return item.Task, nil
}
