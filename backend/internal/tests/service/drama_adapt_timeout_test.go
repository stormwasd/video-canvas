package service_test

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"video-canvas/internal/drama"
	"video-canvas/internal/llmgateway"
	"video-canvas/internal/pkg/errcode"
)

type adaptDeadlineStreamer struct {
	remaining []time.Duration
	deadlines []time.Time
	outputs   []string
	err       error
}

func (s *adaptDeadlineStreamer) Stream(ctx context.Context, _ llmgateway.Target, _ llmgateway.Request, _ func(llmgateway.Event)) (*llmgateway.Result, error) {
	deadline, ok := ctx.Deadline()
	if ok {
		s.remaining = append(s.remaining, time.Until(deadline))
		s.deadlines = append(s.deadlines, deadline)
	}
	if s.err != nil {
		return nil, s.err
	}
	text := s.outputs[0]
	s.outputs = s.outputs[1:]
	return &llmgateway.Result{Text: text}, nil
}

func TestDramaAdaptDeadlineAllowsSlowReasoningAndRepair(t *testing.T) {
	r := newDramaMemory()
	stream := &adaptDeadlineStreamer{outputs: []string{`{"prompt":""}`, `{"prompt":"静态远景。"}`}}
	s, _ := dramaTestService(r, stream, nil)
	_, _, _, err := s.AdaptSegment(context.Background(), &r.project, "generic", drama.AdaptInput{Source: "静态远景。", Seconds: 5})
	if err != nil {
		t.Fatal(err)
	}
	if len(stream.remaining) != 2 {
		t.Fatalf("应允许校验修复一次：%v", stream.remaining)
	}
	if !stream.deadlines[0].Equal(stream.deadlines[1]) {
		t.Fatal("校验修复必须共享首次调用的总预算，不能重新计时")
	}
	for _, remaining := range stream.remaining {
		if remaining < 4*time.Minute || remaining > 5*time.Minute {
			t.Fatalf("转写总预算应为5分钟，不能在50秒取消：%v", remaining)
		}
	}
}

func TestDramaAdaptHonorsCallerDeadline(t *testing.T) {
	r := newDramaMemory()
	stream := &adaptDeadlineStreamer{outputs: []string{`{"prompt":"静态远景。"}`}}
	s, _ := dramaTestService(r, stream, nil)
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	if _, _, _, err := s.AdaptSegment(ctx, &r.project, "generic", drama.AdaptInput{Source: "静态远景。", Seconds: 5}); err != nil {
		t.Fatal(err)
	}
	if len(stream.remaining) != 1 || stream.remaining[0] > 2*time.Second {
		t.Fatalf("不能延长调用方的截止时间：%v", stream.remaining)
	}
}

func TestDramaAdaptFailureExplainsTimeoutWithoutCharging(t *testing.T) {
	for _, tc := range []struct {
		name string
		err  error
		want string
	}{
		{"总时限", context.DeadlineExceeded, "转写等待超时"},
		{"取消", context.Canceled, "转写已取消"},
		{"首事件", llmgateway.ErrFirstEvent, "长时间没有响应"},
		{"正文停滞", llmgateway.ErrContentStall, "长时间没有产出正文"},
		{"空闲", llmgateway.ErrIdleTimeout, "长时间没有响应"},
		{"断开", errors.New("private transport failure"), "文本模型没有返回结果"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := newDramaMemory()
			s, _ := dramaTestService(r, &adaptDeadlineStreamer{err: tc.err}, nil)
			_, credits, _, err := s.AdaptSegment(context.Background(), &r.project, "generic", drama.AdaptInput{Source: "静态远景。", Seconds: 5})
			var business *errcode.Error
			if !errors.As(err, &business) || business.Code != errcode.ErrDramaAdaptFailed.Code || !strings.Contains(business.Msg, tc.want) {
				t.Fatalf("应说明失败原因：%v", err)
			}
			if strings.Contains(business.Msg, "private transport") || credits != 0 || len(r.ledger) != 0 {
				t.Fatalf("失败不扣分、不泄露内部错误：%+v credits=%d", business, credits)
			}
		})
	}
}
