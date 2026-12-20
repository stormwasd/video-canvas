package service_test

import (
	"context"
	"testing"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/idcodec"
)

func TestSegmentVideoCanvasReconcilesVersions(t *testing.T) {
	ctx := context.Background()
	s, r, c, segment := boardSetup(t)
	canvas := uint64(9)
	task := model.GenerationTask{ID: 11, UserID: 1, CanvasProjectID: &canvas, NodeID: "seg:" + segment, Kind: "video", Status: "succeeded", OutputJSON: []byte(`[{"asset_id":41,"url":"/files/one","media_type":"video"}]`)}
	r.Tasks = []model.GenerationTask{task}
	if _, err := s.List(ctx, 1, 7, 1); err != nil {
		t.Fatal(err)
	}
	node := c.graph(t).Node("video_" + segment)
	if node == nil || node.Data()["assetId"] != "41" {
		t.Fatalf("旧视频没有进入画布：%v", node)
	}
	task.ID = 12
	task.OutputJSON = []byte(`[{"asset_id":42,"url":"/files/two","media_type":"video"}]`)
	r.Tasks = append(r.Tasks, task)
	if err := s.OnTaskChanged(ctx, &task); err != nil {
		t.Fatal(err)
	}
	node = c.graph(t).Node(node.ID())
	if node.Data()["assetId"] != "42" || len(node.Data()["outputs"].([]any)) != 2 {
		t.Fatal(node)
	}
	sid, _ := idcodec.Decode(segment)
	// 手动切回旧版本 11 后，普通对账与迟到的旧回调（11）都不会覆盖或重复写回画布。
	chosen := idcodec.ID(11)
	if _, err := s.Update(ctx, 1, sid, &model.UpdateDramaSegmentReq{Revision: r.Rows[0].Revision, ChosenTaskID: &chosen}); err != nil {
		t.Fatal(err)
	}
	writes := c.writes
	if err := s.OnTaskChanged(ctx, &r.Tasks[0]); err != nil {
		t.Fatal(err)
	}
	if c.graph(t).Node(node.ID()).Data()["assetId"] != "41" || c.writes != writes {
		t.Fatal("迟到通知覆盖了采用或重复写回")
	}
	if err := s.Delete(ctx, 1, sid); err != nil {
		t.Fatal(err)
	}
	if c.graph(t).Node(node.ID()) != nil {
		t.Fatal("删除片段后仍有绑定节点")
	}
}

func TestSegmentVideoCanvasTracksPendingWithoutReplacingChosen(t *testing.T) {
	ctx := context.Background()
	s, r, c, segment := boardSetup(t)
	canvas := uint64(9)
	task := model.GenerationTask{ID: 11, UserID: 1, CanvasProjectID: &canvas, NodeID: "seg:" + segment, Kind: "video", Status: "running"}
	r.Tasks = []model.GenerationTask{task}
	if err := s.OnTaskChanged(ctx, &task); err != nil {
		t.Fatal(err)
	}
	n := c.graph(t).Node("video_" + segment)
	if n == nil || n.Data()["taskId"] != "11" || n.Data()["status"] != "running" {
		t.Fatal(n)
	}
	r.Tasks[0].Status = "failed"
	r.Tasks[0].ErrorMessage = "生成失败"
	if err := s.OnTaskChanged(ctx, &r.Tasks[0]); err != nil {
		t.Fatal(err)
	}
	d := c.graph(t).Node(n.ID()).Data()
	if d["status"] != "error" || d["error"] != "生成失败" || d["pendingTaskIds"] != nil {
		t.Fatal(d)
	}
}

func TestSegmentVideoRestoresEditableReferences(t *testing.T) {
	ctx := context.Background()
	s, r, c, segment := boardSetup(t)
	source := "走进@[厨房](n_kitchen)，镜头回到@[厨房](n_kitchen)。"
	r.Rows[0].Prompt = source
	canvas := uint64(9)
	task := model.GenerationTask{ID: 11, UserID: 1, CanvasProjectID: &canvas, NodeID: "seg:" + segment, Kind: "video", Status: "running", InputJSON: []byte(`{"prompt":"走进图片1，镜头回到图片1。","images":["5"]}`)}
	r.Tasks = []model.GenerationTask{task}
	if _, err := s.List(ctx, 1, 7, 1); err != nil {
		t.Fatal(err)
	}
	g := c.graph(t)
	n := g.Node("video_" + segment)
	if n.Data()["params"].(map[string]any)["prompt"] != source || len(g.Edges) != 1 || g.Edges[0].Source() != "n_kitchen" || g.Edges[0].Target() != n.ID() {
		t.Fatalf("引用和连线未恢复：%v %v", n.Data(), g.Edges)
	}
}

func TestSegmentVideoChosenPromptAndEdges(t *testing.T) {
	ctx := context.Background()
	s, r, c, segment := boardSetup(t)
	canvas := uint64(9)
	c.payload = []byte(`{"nodes":[{"id":"a","type":"canvas","data":{"kind":"image","assetId":"5"}},{"id":"b","type":"canvas","data":{"kind":"character","assetId":"6","character":{"voice":{"assetId":"7"}}}},{"id":"board","type":"canvas","data":{"kind":"image","assetId":"8","src":"/board","drama":{"board":{"segmentId":"` + segment + `"}}}}]}`)
	first, second := "图片1是本段的分镜宫格图，跟随@[客厅](a)。", "跟随@[小熊](b)。"
	t1 := model.GenerationTask{ID: 11, UserID: 1, CanvasProjectID: &canvas, NodeID: "seg:" + segment, Kind: "video", Status: "succeeded", InputJSON: []byte(`{"prompt":"第一版","images":["8","5"]}`), EditorPrompt: &first, OutputJSON: []byte(`[{"asset_id":21,"media_type":"video"}]`)}
	t2 := t1
	t2.ID, t2.EditorPrompt, t2.InputJSON, t2.OutputJSON = 12, &second, []byte(`{"prompt":"第二版","images":["6"],"audios":["7"]}`), []byte(`[{"asset_id":22,"media_type":"video"}]`)
	r.Tasks = []model.GenerationTask{t1, t2}
	if _, err := s.List(ctx, 1, 7, 1); err != nil {
		t.Fatal(err)
	}
	g := c.graph(t)
	id := "video_" + segment
	if g.Node(id).Data()["prompt"] != "@[故事板](board)是本段的分镜宫格图，跟随@[客厅](a)。" || len(g.Edges) != 2 || g.Edges[0].Source() != "board" || g.Edges[1].Source() != "a" {
		t.Fatalf("第一版来源未复原：%v %v", g.Node(id), g.Edges)
	}
	sid, _ := idcodec.Decode(segment)
	chosen := idcodec.ID(12)
	if _, err := s.Update(ctx, 1, sid, &model.UpdateDramaSegmentReq{Revision: r.Rows[0].Revision, ChosenTaskID: &chosen}); err != nil {
		t.Fatal(err)
	}
	g = c.graph(t)
	params := g.Node(id).Data()["params"].(map[string]any)
	if params["prompt"] != second || params["images"] != nil || params["audios"] != nil || len(g.Edges) != 1 || g.Edges[0].Source() != "b" {
		t.Fatalf("第二版应引用角色：%v %v", params, g.Edges)
	}
	params["prompt"] = "画布里的手改稿"
	g.Edges = nil
	var err error
	c.payload, err = g.Marshal()
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.List(ctx, 1, 7, 1); err != nil {
		t.Fatal(err)
	}
	g = c.graph(t)
	if len(g.Edges) != 0 || g.Node(id).Data()["params"].(map[string]any)["prompt"] != "画布里的手改稿" {
		t.Fatal("读取时覆盖了用户编辑")
	}
}
