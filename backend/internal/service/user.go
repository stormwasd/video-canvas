package service

import (
	"context"
	"errors"
	"strings"
	"time"

	"go.uber.org/zap"
	"golang.org/x/crypto/bcrypt"

	"video-canvas/internal/cache"
	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/pkg/logger"
	"video-canvas/internal/pkg/utils"
	"video-canvas/internal/repository"
)

// UserRepo 是用户服务的数据访问接口（真实实现是 repository.UserRepository）。
type UserRepo interface {
	// GetByID 按 id 查询用户，不存在返回 repository.ErrNotFound。
	GetByID(ctx context.Context, id uint64) (*model.User, error)
	// GetByUsername 按用户名查询用户，不存在返回 repository.ErrNotFound。
	GetByUsername(ctx context.Context, username string) (*model.User, error)
	// GetByEmail 按邮箱查询用户（小写），不存在返回 repository.ErrNotFound。
	GetByEmail(ctx context.Context, email string) (*model.User, error)
	// Update 按 id 更新指定字段，用户不存在返回 repository.ErrNotFound。
	Update(ctx context.Context, id uint64, fields map[string]any) error
	// ResetPassword 原子地改密码哈希并把 token_version +1。
	ResetPassword(ctx context.Context, id uint64, hash string) error
	// Count 统计用户数。
	Count(ctx context.Context) (int64, error)
	// EmailExists 邮箱是否已被注册（按小写比较）。
	EmailExists(ctx context.Context, email string) (bool, error)
	// InsertLoginLog 写一条登录记录。
	InsertLoginLog(ctx context.Context, l *model.UserLoginLog) error
	// WithTx 在一个事务里执行 fn（注册用），fn 返回错误整体回滚。
	WithTx(ctx context.Context, fn func(tx repository.UserTx) error) error
}

// RegisterCodeStore 保存注册验证码并提供发码限频原语（真实实现是 cache.NewRegisterCodeStore）。
type RegisterCodeStore interface {
	// Save 保存（覆盖）邮箱的验证码并清零错误次数。
	Save(ctx context.Context, email, code string, ttl time.Duration) error
	// Check 原子校验：正确则一次性消费；错误累计到 maxAttempts 次后作废。
	Check(ctx context.Context, email, code string, maxAttempts int) (bool, error)
	// TryLock 占住 key 一段时间，ttl 内再次尝试返回 false。
	TryLock(ctx context.Context, key string, ttl time.Duration) (bool, error)
	// Allow 固定窗口限频：window 内超过 limit 次返回 false。
	Allow(ctx context.Context, key string, limit int, window time.Duration) (bool, error)
	// Count 只读返回 Allow 在当前窗口内的累计次数，不递增。
	Count(ctx context.Context, key string) (int, error)
}

// RegisterPolicy 提供注册相关的运行时设置（后台可改，库值优先，config 为缺省）。
type RegisterPolicy interface {
	// RegisterEnabled 注册开关是否打开。
	RegisterEnabled(ctx context.Context) (bool, error)
	// InitialCredits 新用户初始积分。
	InitialCredits(ctx context.Context) (int, error)
}

// RegisterMail 提供注册需要的邮件能力（真实实现是 SMTPService）。
type RegisterMail interface {
	// Enabled SMTP 是否已配置并启用。
	Enabled(ctx context.Context) (bool, error)
	// SendVerifyCode 向 to 发送注册验证码；失败返回 errcode.ErrSMTPSendFailed 等业务错误。
	SendVerifyCode(ctx context.Context, to, code string) error
	// SendPasswordResetCode 向 to 发送找回密码验证码。
	SendPasswordResetCode(ctx context.Context, to, code string) error
}

// ClientMeta 是请求方的客户端信息，写进登录记录与用于发码限频。
type ClientMeta struct {
	IP        string
	UserAgent string
}

// UserDeps 是用户服务的依赖与配置。
type UserDeps struct {
	Repo       UserRepo
	Cache      *cache.UserCache // 用户状态缓存，Redis 未启用时是空操作
	Codes      RegisterCodeStore
	ResetCodes RegisterCodeStore // 找回密码验证码，与注册码分开存储
	Policy     RegisterPolicy
	Mail       RegisterMail

	JWTSecret      string
	JWTIssuer      string
	JWTExpireHours int
	// Debug 为 true（gin debug 模式）时把验证码打印到日志，方便本地联调；release 模式绝不输出。
	Debug bool
}

// UserService 负责登录、注册（含验证码）、鉴权状态查询。
type UserService struct {
	UserDeps
}

// NewUserService 创建用户服务。
func NewUserService(deps UserDeps) *UserService {
	return &UserService{UserDeps: deps}
}

// maxUserAgentLen 是登录记录里 User-Agent 的最大长度（库字段 255）。
const maxUserAgentLen = 255

// Login 用户名密码登录，成功返回 token、过期时间与角色。
// 用户不存在和密码错误统一返回同一个错误，避免暴露「用户名是否存在」；停用账号在密码正确后才提示，避免泄露账号状态。
func (s *UserService) Login(ctx context.Context, username, password string, meta ClientMeta) (*model.LoginView, error) {
	// 账号裁掉首尾空格：从后台复制、或移动端输入法补空格时，带空格的账号查不到用户，
	// 用户只会看到「用户名或密码错误」，与邮箱路径的归一化行为保持一致
	username = strings.TrimSpace(username)
	// 1. 按用户名查用户，不存在时记一条 badpw（user_id=0）并返回「用户名或密码错误」
	user, err := s.Repo.GetByUsername(ctx, username)
	// 用户名优先：只有查不到且输入含 @ 时才按邮箱找。两者冲突时用户名获胜，
	// 注册已禁止新用户用邮箱格式的用户名，历史数据不会被这条回退改变登录行为。
	if errors.Is(err, repository.ErrNotFound) && strings.Contains(username, "@") {
		user, err = s.Repo.GetByEmail(ctx, normalizeEmail(username))
	}
	if errors.Is(err, repository.ErrNotFound) {
		s.logLogin(ctx, 0, model.LoginKindLogin, model.LoginResultBadPw, meta)
		return nil, errcode.ErrInvalidCredential
	}
	if err != nil {
		return nil, err
	}

	// 2. 校验密码：数据库存的是 bcrypt 哈希，不能直接比较明文
	if err := bcrypt.CompareHashAndPassword([]byte(user.Password), []byte(password)); err != nil {
		s.logLogin(ctx, user.ID, model.LoginKindLogin, model.LoginResultBadPw, meta)
		return nil, errcode.ErrInvalidCredential
	}

	// 3. 账号已停用：记 blocked，返回 403（前端据此提示联系管理员）
	if user.Status == model.UserStatusDisabled {
		s.logLogin(ctx, user.ID, model.LoginKindLogin, model.LoginResultBlocked, meta)
		return nil, errcode.ErrAccountDisabled
	}

	// 4. 签发 JWT：载荷带用户 ID、用户名和当前 token_version（重置密码后旧 token 靠它失效）
	view, err := s.issueToken(user)
	if err != nil {
		return nil, err
	}

	// 5. 更新最近登录时间并写成功记录。这两步只是运营辅助信息，失败只记日志，不能因此让用户登不进去
	if err := s.Repo.Update(ctx, user.ID, map[string]any{"last_login_at": time.Now()}); err != nil {
		logger.Warn("更新最近登录时间失败", zap.Error(err), zap.Uint64("user_id", user.ID))
	}
	s.logLogin(ctx, user.ID, model.LoginKindLogin, model.LoginResultOK, meta)
	return view, nil
}

// 找回密码的验证码与限频参数：验证码 10 分钟、最多错 5 次；同邮箱 60 秒冷却、同 IP 每小时 20 次。
const (
	forgotCodeTTL       = 10 * time.Minute
	forgotCodeAttempts  = 5
	forgotEmailCooldown = 60 * time.Second
	forgotIPLimit       = 20
	forgotIPWindow      = time.Hour

	// 同邮箱累计猜错验证码的上限与窗口：验证码本身错 5 次作废，但换新码会清零，
	// 光靠它挡不住「不停换码继续猜」。这个计数不随换码清零，窗口内达到上限就锁定。
	forgotFailLimit  = 10
	forgotFailWindow = time.Hour
)

// errForgotLocked 是邮箱累计猜错过多被锁定时的错误；文案不带精确时长，窗口从第一次猜错起算。
var errForgotLocked = errcode.ErrTooManyReqs.WithText("errors.auth.codeLocked", "验证码错误次数过多，请稍后再试", nil)

func forgotFailKey(email string) string { return "fail:" + email }

// forgotLocked 邮箱当前窗口内累计猜错是否已达上限。按邮箱计数、不看账号是否存在，
// 所以锁定状态不能用来判断邮箱是否注册。
func (s *UserService) forgotLocked(ctx context.Context, email string) error {
	n, err := s.ResetCodes.Count(ctx, forgotFailKey(email))
	if err != nil {
		return err
	}
	if n >= forgotFailLimit {
		return errForgotLocked
	}
	return nil
}

// recordForgotFail 记一次验证码猜错。计数失败只记日志：不能因此让「验证码错误」变成别的错误。
func (s *UserService) recordForgotFail(ctx context.Context, email string) {
	if _, err := s.ResetCodes.Allow(ctx, forgotFailKey(email), forgotFailLimit, forgotFailWindow); err != nil {
		logger.Warn("找回密码：记录验证码错误次数失败", zap.Error(err))
	}
}

// SendForgotPasswordCode 给邮箱发找回密码验证码（POST /auth/forgot-password/code）。
// 响应不能用来枚举账号：邮箱存不存在都同样快速返回成功，查账号和发信都放在后台做。
// 同步发信的话，已注册邮箱要多等一次 SMTP 往返（且失败会把 SMTP 错误带给调用方），
// 这个耗时与报错差异足以判断邮箱是否注册。
func (s *UserService) SendForgotPasswordCode(ctx context.Context, email string, meta ClientMeta) error {
	enabled, err := s.Mail.Enabled(ctx)
	if err != nil {
		return err
	}
	if !enabled {
		return errcode.ErrSMTPNotConfigured
	}
	email = normalizeEmail(email)
	if !strings.Contains(email, "@") {
		return errcode.ErrInvalidParams.WithText("errors.auth.badEmail", "邮箱格式不正确", nil)
	}
	if err := s.forgotLocked(ctx, email); err != nil {
		return err
	}
	allowed, err := s.ResetCodes.Allow(ctx, "ip:"+meta.IP, forgotIPLimit, forgotIPWindow)
	if err != nil {
		return err
	}
	if !allowed {
		return errcode.ErrTooManyReqs
	}
	locked, err := s.ResetCodes.TryLock(ctx, "email:"+email, forgotEmailCooldown)
	if err != nil {
		return err
	}
	if !locked {
		return errcode.ErrTooManyReqs.WithText("errors.auth.codeTooFrequent", "验证码发送过于频繁，请 60 秒后再试", nil)
	}
	code, err := newRegisterCode()
	if err != nil {
		return err
	}
	// 邮箱不存在也照常保存验证码，让这一步的耗时与存在时一致
	if err := s.ResetCodes.Save(ctx, email, code, forgotCodeTTL); err != nil {
		return err
	}
	// 请求返回后 ctx 会被取消，后台任务要脱离它，并自己限时
	go s.sendResetCodeMail(context.WithoutCancel(ctx), email, code)
	return nil
}

// forgotMailTimeout 是后台发找回密码邮件（含查账号）的总时限。
const forgotMailTimeout = 30 * time.Second

// sendResetCodeMail 在后台查账号并发验证码邮件：邮箱不存在就不发；任何失败只记日志，不回传给调用方。
func (s *UserService) sendResetCodeMail(ctx context.Context, email, code string) {
	ctx, cancel := context.WithTimeout(ctx, forgotMailTimeout)
	defer cancel()
	// 日志不记邮箱明文和验证码
	if _, err := s.Repo.GetByEmail(ctx, email); err != nil {
		if !errors.Is(err, repository.ErrNotFound) {
			logger.Warn("找回密码：查询账号失败", zap.Error(err))
		}
		return
	}
	if err := s.Mail.SendPasswordResetCode(ctx, email, code); err != nil {
		logger.Warn("找回密码：验证码邮件发送失败", zap.Error(err))
	}
}

// ResetPasswordByEmail 用邮箱验证码设置新密码（POST /auth/forgot-password/reset）。
// 验证码一次性；不直接返回 token，前端跳登录页用新密码登录。
// 成功后写一条 kind=reset 的登录记录：自助改密码没有管理员在场，出问题只能靠这条记录追溯。
func (s *UserService) ResetPasswordByEmail(
	ctx context.Context, email, code, newPassword string, meta ClientMeta,
) error {
	email = normalizeEmail(email)
	if err := s.forgotLocked(ctx, email); err != nil {
		return err
	}
	u, err := s.Repo.GetByEmail(ctx, email)
	if errors.Is(err, repository.ErrNotFound) {
		// 账号不存在也照常比对并计一次错，让这条路径与「码错」的耗时、锁定行为一致
		_, _ = s.ResetCodes.Check(ctx, email, code, forgotCodeAttempts)
		s.recordForgotFail(ctx, email)
		return errcode.ErrCodeInvalid
	}
	if err != nil {
		return err
	}
	// 密码规则先校验：不合规时不消费验证码，用户改完还能用同一个码重试
	if err := validateNewPassword(u.Username, newPassword); err != nil {
		return err
	}
	ok, err := s.ResetCodes.Check(ctx, email, code, forgotCodeAttempts)
	if err != nil {
		return err
	}
	if !ok {
		s.recordForgotFail(ctx, email)
		return errcode.ErrCodeInvalid
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(newPassword), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	if err := s.Repo.ResetPassword(ctx, u.ID, string(hash)); err != nil {
		return err
	}
	s.InvalidateUser(ctx, u.ID)
	s.logLogin(ctx, u.ID, model.LoginKindReset, model.LoginResultOK, meta)
	return nil
}

// IssueToken 为用户签发 JWT 并组装登录响应（与登录同构）；个人中心改密码成功后用它给当前设备续签。
func (s *UserService) IssueToken(u *model.User) (*model.LoginView, error) { return s.issueToken(u) }

// issueToken 为用户签发 JWT 并组装登录响应。
func (s *UserService) issueToken(u *model.User) (*model.LoginView, error) {
	token, expireAt, err := utils.GenerateToken(uint(u.ID), u.Username, u.TokenVersion, s.JWTSecret, s.JWTIssuer, s.JWTExpireHours)
	if err != nil {
		return nil, err
	}
	return &model.LoginView{Token: token, ExpireAt: expireAt, Role: u.Role}, nil
}

// IssueTokenWithTTL 按指定有效期签发 JWT：命令行设备授权用它（按后台配置的天数）。
// 与网页会话的 jwt.expire_hours 分开——命令行是「装一次、长期用」，网页是多设备短会话。
// 签发的仍是同一套令牌（含 token_version），改密码后命令行登录态同样失效。
func (s *UserService) IssueTokenWithTTL(u *model.User, ttl time.Duration) (*model.LoginView, error) {
	if ttl <= 0 {
		return s.issueToken(u)
	}
	token, expireAt, err := utils.GenerateTokenFor(uint(u.ID), u.Username, u.TokenVersion, s.JWTSecret, s.JWTIssuer, ttl)
	if err != nil {
		return nil, err
	}
	return &model.LoginView{Token: token, ExpireAt: expireAt, Role: u.Role}, nil
}

// logLogin 写一条登录记录。写失败只记日志：记录是审计辅助，不影响登录结果。
func (s *UserService) logLogin(ctx context.Context, userID uint64, kind, result string, meta ClientMeta) {
	l := &model.UserLoginLog{UserID: userID, Kind: kind, Result: result, IP: meta.IP, UserAgent: truncate(meta.UserAgent, maxUserAgentLen)}
	if err := s.Repo.InsertLoginLog(ctx, l); err != nil {
		logger.Warn("写登录记录失败", zap.Error(err), zap.Uint64("user_id", userID), zap.String("result", result))
	}
}

// State 返回鉴权用的用户当前状态（角色、停用状态、token_version），优先读缓存；用户不存在返回 (nil, nil)。
// RequireActive 与 RequireAdmin / RequireSuperAdmin 共用它：封禁、改角色、重置密码后主动 InvalidateUser，立即生效。
func (s *UserService) State(ctx context.Context, id uint64) (*model.User, error) {
	// 1. 先查缓存；未启用 Redis、未命中或读取出错都继续查库（缓存只是加速，不能影响鉴权）
	if u, err := s.Cache.Get(ctx, id); err == nil && u != nil {
		return u, nil
	}
	// 2. 查库：不存在返回 (nil, nil)，由中间件按未登录处理；库故障返回 error，由中间件按 500 处理，而不是误放行
	u, err := s.Repo.GetByID(ctx, id)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	// 3. 回写缓存；写失败只影响下次命中率，所以忽略
	_ = s.Cache.Set(ctx, u)
	return u, nil
}

// InvalidateUser 删除用户的状态缓存。封禁、启用、改角色、重置密码、改并发上限后必须调用，否则最多 30 分钟后才生效。
func (s *UserService) InvalidateUser(ctx context.Context, id uint64) {
	if err := s.Cache.Delete(ctx, id); err != nil {
		logger.Warn("删除用户缓存失败", zap.Error(err), zap.Uint64("user_id", id))
	}
}
