package service

import (
	"context"
	"errors"

	"video-canvas/internal/agent/canvasgraph"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/repository"
)

// PreviewDramaLayout 根据编辑器当前的几何和短剧归属计算分组。仅返回位置补丁，
// 由编辑器将整批改动记为一次撤销操作，再通过原有 revision 保存。
func (s *CanvasProjectService) PreviewDramaLayout(ctx context.Context, user, id uint64, nodes []canvasgraph.Node, only []string) ([]canvasgraph.Change, error) {
	// 1. 校验短剧画布归属，预览不触发剧本或片场同步。
	cv, err := s.repo.GetByID(ctx, user, id)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, errcode.ErrCanvasNotFound
	}
	if err != nil {
		return nil, err
	}
	if cv.DramaID == nil {
		return nil, errcode.ErrInvalidParams.WithText("errors.drama.layoutCanvas", "仅短剧画布支持整理短剧节点", nil)
	}
	// 2. 编辑器可能有尚未存盘的拖动，用请求中的布局计算差异。
	g := &canvasgraph.Graph{Nodes: nodes}
	seen := map[string]bool{}
	for _, n := range nodes {
		if n.ID() == "" || seen[n.ID()] {
			return nil, errcode.ErrCanvasPayload
		}
		seen[n.ID()] = true
	}
	var ids map[string]bool
	if only != nil {
		ids = map[string]bool{}
		for _, id := range only {
			ids[id] = true
		}
	}
	work := g.Clone()
	canvasgraph.GroupDramaNodes(work, ids)
	return canvasgraph.Diff(g, work), nil
}
