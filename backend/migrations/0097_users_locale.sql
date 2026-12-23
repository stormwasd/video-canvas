-- 用户的界面语言：zh-CN / en-US；空串表示没选过，前端跟随浏览器。允许的值由 service 校验，加语言不用改表。
ALTER TABLE users ADD COLUMN locale varchar(16) NOT NULL DEFAULT '';
