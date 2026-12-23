package arch_test

// 国际化架构测试（设计见 docs/design/国际化/国际化.md §6.8、§13）：
//   - 每个 WithText("key", "中文", ...) 的 key 都要有英文翻译，且中英文的 {{占位}} 一致；
//   - 已迁移的文件里不能再用 WithMsg 传中文字面量（WithMsg 的文案不会被翻译）。

import (
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
	"unicode"

	"video-canvas/internal/pkg/i18n"
)

// i18nMigrated 是已经完成国际化迁移的文件（相对 internal/）。按阶段往里加，加进来之后就不能再写中文 WithMsg。
var i18nMigrated = []string{
	"handler/canvas_share.go",
	"service/canvas_archive_jobs.go",
	"service/canvas_collaboration.go",
	"service/canvas_collaboration_library.go",
	"service/canvas_cut.go",
	"service/canvas_media_draft.go",
	"service/canvas_ops.go",
	"service/canvas_project.go",
	"service/canvas_share.go",
	"service/canvas_share_guard.go",
	"handler/bind.go",
	"handler/me.go",
	"service/me.go",
	"service/me_password.go",
	"service/password_rules.go",
	"service/user.go",
	"service/user_register.go",
	"service/drama_segment_edit.go",
	"service/generation_task_helpers.go",
	"service/generation_task_query.go",
	"service/generation_filing.go",
	"service/generation_task_store.go",
	"service/asset.go",
	"service/asset_direct.go",
	"service/asset_library.go",
	"service/asset_delete.go",
	"service/pricing_settings.go",
	"service/payment_admin_product.go",
	"service/payment_admin.go",
	"service/payment_admin_order.go",
	"service/payment_admin_channel.go",
	"service/payment_order.go",
	"service/smtp_settings.go",
	"service/drama.go",
	"service/drama_agent_job.go",
	"service/drama_board.go",
	"service/drama_episode.go",
	"service/drama_job.go",
	"service/drama_layout.go",
	"service/drama_media.go",
	"service/drama_media_guard.go",
	"service/drama_pipeline.go",
	"service/drama_planning.go",
	"service/drama_preflight.go",
	"service/drama_segment_generate.go",
	"service/drama_share.go",
	"service/drama_storyboard.go",
	"service/drama_text.go",
	"service/drama_script_entity.go",
	"service/drama_script_convert.go",
}

// walkGo 解析 internal/ 下全部非测试 Go 文件，对每个调用表达式执行 fn。
func walkGo(t *testing.T, fn func(rel string, fset *token.FileSet, call *ast.CallExpr)) {
	t.Helper()
	fset := token.NewFileSet()
	err := filepath.WalkDir(internalDir, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(internalDir, path)
		if d.IsDir() {
			if rel == "tests" {
				return filepath.SkipDir
			}
			return nil
		}
		if !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return nil
		}
		f, err := parser.ParseFile(fset, path, nil, 0)
		if err != nil {
			return err
		}
		ast.Inspect(f, func(n ast.Node) bool {
			if call, ok := n.(*ast.CallExpr); ok {
				fn(filepath.ToSlash(rel), fset, call)
			}
			return true
		})
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}

// methodName 返回 x.Method(...) 里的 Method，不是方法调用时返回空串。
func methodName(call *ast.CallExpr) string {
	if sel, ok := call.Fun.(*ast.SelectorExpr); ok {
		return sel.Sel.Name
	}
	return ""
}

// stringArg 取第 i 个参数的字符串字面量；不是字面量（变量、常量）时 ok 为 false。
func stringArg(call *ast.CallExpr, i int) (string, bool) {
	if i >= len(call.Args) {
		return "", false
	}
	lit, ok := call.Args[i].(*ast.BasicLit)
	if !ok || lit.Kind != token.STRING {
		return "", false
	}
	s, err := strconv.Unquote(lit.Value)
	return s, err == nil
}

func hasHan(s string) bool {
	return strings.IndexFunc(s, func(r rune) bool { return unicode.Is(unicode.Han, r) }) >= 0
}

func TestWithTextKeysHaveEnglish(t *testing.T) {
	n := 0
	walkGo(t, func(rel string, fset *token.FileSet, call *ast.CallExpr) {
		if methodName(call) != "WithText" {
			return
		}
		pos := fset.Position(call.Pos())
		key, ok := stringArg(call, 0)
		if !ok {
			t.Errorf("%s:%d WithText 的 key 必须是字符串字面量，才能静态检查翻译", rel, pos.Line)
			return
		}
		n++
		if !i18n.Has(i18n.EnUS, key) {
			t.Errorf("%s:%d 缺英文翻译：%s", rel, pos.Line, key)
			return
		}
		// 中文是常量时没法静态比较占位，只检查 key
		if zh, ok := stringArg(call, 1); ok {
			en := i18n.T(i18n.EnUS, key, "", nil)
			if !slices.Equal(i18n.Placeholders(zh), i18n.Placeholders(en)) {
				t.Errorf("%s:%d %s 的占位不一致：中文 %v，英文 %v", rel, pos.Line, key, i18n.Placeholders(zh), i18n.Placeholders(en))
			}
		}
	})
	if n == 0 {
		t.Fatal("一个 WithText 都没扫到，扫描逻辑可能坏了")
	}
}

func TestMigratedFilesHaveNoChineseWithMsg(t *testing.T) {
	migrated := map[string]bool{}
	for _, f := range i18nMigrated {
		migrated[f] = true
	}
	seen := map[string]bool{}
	walkGo(t, func(rel string, fset *token.FileSet, call *ast.CallExpr) {
		if !migrated[rel] {
			return
		}
		seen[rel] = true
		if methodName(call) != "WithMsg" {
			return
		}
		if s, ok := stringArg(call, 0); ok && hasHan(s) {
			t.Errorf("%s:%d 已迁移国际化的文件不能用 WithMsg 写中文（%q），改用 WithText", rel, fset.Position(call.Pos()).Line, s)
		}
	})
	for _, f := range i18nMigrated {
		if !seen[f] {
			t.Errorf("迁移清单里的 %s 不存在或没有任何调用，请更新清单", f)
		}
	}
}
