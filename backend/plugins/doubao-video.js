/**
 * 火山引擎豆包 · 视频（方舟 Ark Seedance）插件（内置，契约 v1）。
 * 改写自 QuantumNous/new-api-plugins（Apache-2.0）plugins/tasks/doubao/1.3.0，按 video-canvas 协议插件契约 v1 重写。
 *
 * 直连方舟的公开 HTTP 接口（渠道 base_url 填 https://ark.cn-beijing.volces.com，路径带 /api/v3）：
 *   POST /api/v3/contents/generations/tasks 提交（返回 {id}），GET /api/v3/contents/generations/tasks/{id} 轮询，异步出片；
 *   状态 queued / running / succeeded / failed / expired / cancelled，成功后 content.video_url 是成片地址。
 * 鉴权：Authorization: Bearer <方舟 API Key>，由宿主按渠道 Key 注入。渠道 Key 直接填方舟控制台创建的 API Key。
 * 上游的网关协议适配（openai_responses / openai_video）、usageSchema 计费、草稿任务改写没有移植。
 * 分辨率 / 时长等由运营在模型能力里配置。2.6 正式型号额外校验方舟的模式、数量、画幅及输出参数。
 * 接口文档：https://docs.volcengine.com/docs/ark/create-video-generation-task-api?lang=zh
 *
 * 上游 meta.models（模型名即方舟的模型 ID 或接入点 ID，upstreamModel 照填）：
 *   视频 Seedance：doubao-seedance-1-0-pro-250528、doubao-seedance-1-0-lite-t2v、doubao-seedance-1-0-lite-i2v、
 *     doubao-seedance-1-5-pro-251215（有声）、doubao-seedance-2-0-260128、doubao-seedance-2-0-fast-260128、
 *     doubao-seedance-2-0-mini-260615、doubao-seedance-2-5-260628、doubao-seedance-2-6-261215
 *
 * 各系列差异（配置模型能力时参考）：
 *   - 视频分辨率：1.0 / 1.5 为 480p-1080p，2.0 为 480p-4k，2.0 fast / mini 只有 480p-720p，2.5 为 480p-4k，2.6 为 720p、1080p、4k；
 *     duration 传 -1 表示让模型自己定时长（1.5 pro 与 2.x）；generate_audio 只有 1.5 pro 与 2.x 有意义，默认有声。
 *   - 按秒计费按输入时长报价，2.6 请配置 4 到 30 的整数秒并提供有效默认值。仅按次计费时可用 -1 让模型选择时长。
 *   - 2.6 普通全能参考明确指定 reference，支持只参考音频。视频编辑和延长有独立的画幅与时长约束，本插件未开放。
 *
 * 写法说明：goja 只保证 ES5.1 + 部分 ES6，所以这里用 var / function，不用可选链与空值合并。
 *
 * 用户输入（宿主按模型能力校验后传入）：
 *   prompt、op、images / videos / audios（参考素材，文件引用换成签名 URL）、
 *   aspect_ratio -> ratio（如 16:9、adaptive）、resolution、duration、seed（旧型号）、generate_audio；
 *   水印固定为 false，camera_fixed / return_last_frame / service_tier 不支持
 *   素材：op=omni 时全部图片作 reference_image；其他模式 1 张图是首帧，2 张是首帧 + 尾帧，旧型号多于 2 张按参考图；
 *   仅 2.6 正式型号的 i2v 首帧和首尾帧显式指定角色，画幅跟随首帧（ratio=adaptive）；
 *   videos -> reference_video，audios -> reference_audio
 *
 * 未验证（上游代码里没有，凭方舟文档印象写的）：连通检查用的任务列表接口 GET /api/v3/contents/generations/tasks?page_size=1；
 * 错误码关键字（余额 / 审核 / 限流）。
 * 没有移植：取消任务（方舟只能取消排队中的任务，行为未核实，走软取消）、列模型导入（方舟模型清单是控制面接口，需要 AK/SK 签名）。
 */
module.exports = {
  meta: {
    apiVersion: 1,
    key: "doubao-video",
    name: "豆包（火山方舟） · 视频",
    version: "1.4.0",
    vendor: "volcengine",
    description: "火山引擎豆包 Seedance 视频生成（异步）",
    auth: { type: "bearer" },
    channelSettings: {
      as: {
        type: "enum",
        label: "素材传输格式",
        description: "图片和音频默认使用存储 URL。2.6 内联素材统一带 data URL 前缀，视频始终使用存储 URL。",
        options: ["url", "dataUrl", "base64"],
        required: true,
        default: "url",
      },
    },
    endpoints: {
      video: { mode: "async", method: "POST", path: "/api/v3/contents/generations/tasks" },
    },
    poll: { firstDelay: 15, interval: 10, maxInterval: 20, jitter: 0.2 },
  },

  buildSubmitRequest: function (ctx) {
    return buildVideoRequest(ctx);
  },

  parseSubmitResponse: function (ctx, resp) {
    var body = resp.body || {};
    if (body.id === undefined || body.id === null || body.id === "") {
      var msg = errorMessageOf(body);
      if (msg) {
        return { immediate: failed(msg, errorCodeOf(body)) };
      }
      throw new Error("上游没有返回任务 id");
    }
    return { providerTaskId: String(body.id) };
  },

  buildQueryRequest: function (ctx) {
    return {
      method: "GET",
      path: taskPath(ctx) + "/" + encodeURIComponent(ctx.task.providerTaskId),
      timeout: 30,
    };
  },

  parseQueryResponse: function (ctx, resp) {
    var body = resp.body || {};
    switch (String(body.status || "").toLowerCase()) {
      case "succeeded":
        var content = body.content || {};
        if (typeof content.video_url !== "string" || content.video_url === "") {
          return failed("上游返回成功，但没有视频地址");
        }
        return {
          status: "succeeded",
          progress: 100,
          outputs: [{ type: "url", url: content.video_url, media_type: "video", mime: "video/mp4" }],
        };
      case "failed":
        return failed(errorMessageOf(body) || "上游任务失败", errorCodeOf(body));
      case "expired":
        return failed(errorMessageOf(body) || "上游任务超时未完成（expired）", errorCodeOf(body) || "expired");
      case "cancelled":
        return failed(errorMessageOf(body) || "上游任务已被取消", errorCodeOf(body) || "cancelled");
      case "running":
      case "processing":
        return { status: "running" };
      default:
        // queued / pending / 未知：继续等待，由任务 deadline 兜底
        return { status: "queued" };
    }
  },

  classifyError: function (ctx, resp) {
    var msg = errorMessageOf(resp.body) || (resp.text || "").slice(0, 300);
    var code = errorCodeOf(resp.body);
    if (!msg && !code) {
      return null;
    }
    var cls = classifyText(code + " " + msg);
    if (ctx.model && ctx.model.upstreamModel === SEEDANCE_26 && resp.status === 400 && /^InvalidParameter(\.|$)/.test(code)) {
      return { class: "terminal", code: code, message: msg || code };
    }
    if (cls === "terminal") {
      return null; // 其余交给宿主默认规则（429 / 5xx 重试，其它 terminal）
    }
    return { class: cls, code: code || undefined, message: msg || code };
  },

  buildCheckRequest: function (ctx) {
    return { method: "GET", path: taskPath(ctx), query: { page_num: 1, page_size: 1 }, timeout: 15 };
  },
};


var TASKS_PATH = "/api/v3/contents/generations/tasks";
var SEEDANCE_26 = "doubao-seedance-2-6-261215";

function taskPath(ctx) {
  var baseUrl = ctx.channel && typeof ctx.channel.baseUrl === "string" ? ctx.channel.baseUrl : "";
  if (/\/api\/v3\/*(?:[?#].*)?$/.test(baseUrl)) {
    return TASKS_PATH.replace(/^\/api\/v3/, "");
  }
  return TASKS_PATH;
}

// ---------------------------------------------------------------------------
// 视频（Seedance）
// ---------------------------------------------------------------------------

// 全能参考只做普通生成。明确选择 reference，避免方舟根据提示词把任务自动判为编辑或延长。
function validateSeedance26Media(input) {
  var images = isArray(input.images) ? input.images.length : 0;
  var videos = isArray(input.videos) ? input.videos.length : 0;
  var audios = isArray(input.audios) ? input.audios.length : 0;
  var total = images + videos + audios;
  switch (input.op || "t2v") {
    case "t2v":
      if (total || !String(input.prompt || "").trim()) {
        throw new Error("Seedance 2.6 文生视频需要提示词，不能携带参考素材");
      }
      break;
    case "i2v":
      if (images < 1 || images > 2 || videos || audios) {
        throw new Error("Seedance 2.6 图生视频只接受 1 张首帧或 2 张首尾帧，多素材请用全能参考");
      }
      break;
    case "omni":
      if (!total) {
        throw new Error("Seedance 2.6 全能参考至少需要一份参考素材，可仅参考音频");
      }
      if (images > 30 || videos > 10 || audios > 10) {
        throw new Error("Seedance 2.6 最多参考 30 张图片、10 个视频和 10 段音频");
      }
      if (input.omni_reference_task_type && input.omni_reference_task_type !== "reference") {
        throw new Error("Seedance 2.6 全能参考仅支持普通生成（reference）");
      }
      break;
    default:
      throw new Error("Seedance 2.6 生成方式必须为 t2v、i2v 或 omni");
  }
}

function applySeedance26Options(body, input) {
  validateSeedance26Media(input);
  var resolution = String(input.resolution || "720p").trim().toLowerCase();
  if (resolution !== "720p" && resolution !== "1080p" && resolution !== "4k") {
    throw new Error("Seedance 2.6 分辨率仅支持 720p、1080p 或 4k");
  }
  var ratio = String(input.aspect_ratio || "adaptive").trim().toLowerCase();
  if (input.op === "i2v" || ratio === "auto") {
    ratio = "adaptive";
  }
  if (["16:9", "4:3", "1:1", "3:4", "9:16", "21:9", "adaptive"].indexOf(ratio) < 0) {
    throw new Error("Seedance 2.6 画幅仅支持自动、16:9、4:3、1:1、3:4、9:16 或 21:9");
  }
  if (input.duration !== undefined && input.duration !== -1 &&
      (typeof input.duration !== "number" || input.duration % 1 !== 0 || input.duration < 4 || input.duration > 30)) {
    throw new Error("Seedance 2.6 时长须为 4 到 30 的整数秒或 -1");
  }
  body.resolution = resolution;
  body.ratio = ratio;
  if (input.op === "omni") {
    body.omni_reference_task_type = "reference";
  }
}

function buildVideoRequest(ctx) {
  var input = ctx.input || {};
  var referenceFormat = (ctx.channel && ctx.channel.settings && ctx.channel.settings.as) || "url";
  var model = ctx.model.upstreamModel;
  // 自定义接入点无法判断底层型号，沿用旧版的素材角色和画幅。
  var explicitFrame = model === SEEDANCE_26 && input.op === "i2v";
  var body = { model: model };
  if (model === SEEDANCE_26) {
    applySeedance26Options(body, input);
    // 方舟的 image_url / audio_url 内联值必须带 MIME 前缀，裸 Base64 不是合法 URL。
    if (referenceFormat === "base64") {
      referenceFormat = "dataUrl";
    }
  } else {
    setIf(body, "ratio", input.aspect_ratio);
    setIf(body, "resolution", input.resolution);
    if (typeof input.seed === "number") {
      body.seed = input.seed;
    }
  }
  body.content = videoContent(input, referenceFormat, explicitFrame);
  if (typeof input.duration === "number") {
    body.duration = input.duration; // -1 表示让模型自己定时长
  }
  if (typeof input.generate_audio === "boolean") {
    body.generate_audio = input.generate_audio;
  }
  body.watermark = false;
  return { method: "POST", path: taskPath(ctx), json: body, timeout: 60 };
}

// content 数组：文本在前，随后是图片 / 视频 / 音频参考。图片和音频按渠道设置传输，视频使用签名 URL。
// 图片标了 filed：用户真人库里在本渠道备案可用的图片由宿主换成 asset://<素材 ID>（传输格式为 base64 时不替换），方舟对真人人脸只认已备案素材。
function videoContent(input, referenceFormat, explicitFrame) {
  var content = [];
  if (input.prompt !== undefined && String(input.prompt) !== "") {
    content.push({ type: "text", text: String(input.prompt) });
  }
  var images = isArray(input.images) ? input.images : [];
  for (var i = 0; i < images.length; i++) {
    var item = { type: "image_url", image_url: { url: { __fileRef: images[i], as: referenceFormat, filed: true } } };
    var role = imageRole(input.op, images.length, i, explicitFrame);
    if (role) {
      item.role = role;
    }
    content.push(item);
  }
  var videos = isArray(input.videos) ? input.videos : [];
  for (var v = 0; v < videos.length; v++) {
    content.push({
      type: "video_url",
      video_url: { url: { __fileRef: videos[v], as: "url" } },
      role: "reference_video",
    });
  }
  var audios = isArray(input.audios) ? input.audios : [];
  for (var a = 0; a < audios.length; a++) {
    content.push({
      type: "audio_url",
      audio_url: { url: { __fileRef: audios[a], as: referenceFormat } },
      role: "reference_audio",
    });
  }
  return content;
}

// 全能参考与多于 2 张都是参考图。旧型号单张首帧沿用方舟默认值，省略 role。
function imageRole(op, total, index, explicitFrame) {
  if (op === "omni" || total > 2) {
    return "reference_image";
  }
  if (total === 2 || explicitFrame) {
    return index === 0 ? "first_frame" : "last_frame";
  }
  return "";
}

// ---------------------------------------------------------------------------
// 通用小工具
// ---------------------------------------------------------------------------

function failed(message, code) {
  var err = { class: classifyText((code || "") + " " + message), message: message };
  if (code) {
    err.code = code;
  }
  return { status: "failed", error: err };
}

// 按错误码 + 文案判断失败分类：审核 → moderation；余额 / 额度 / 欠费 → provider_balance；限流 / 过载 → retryable；其余 terminal。
function classifyText(text) {
  var s = String(text || "").toLowerCase();
  if (/sensitive|moderation|contentsecurity|content[ _-]?policy|violat|违规|审核|敏感/.test(s)) {
    return "moderation";
  }
  if (/overdue|insufficient|balance|quota|setlimitexceeded|credit|欠费|余额|额度/.test(s)) {
    return "provider_balance";
  }
  if (/ratelimit|rate limit|overloaded|toomanyrequests|限流|过载/.test(s)) {
    return "retryable";
  }
  return "terminal";
}

// 方舟的错误体：{error:{code,message}}（任务查询里 failed 任务同样带 error）。
function errorMessageOf(body) {
  if (!body || typeof body !== "object") {
    return "";
  }
  var e = body.error;
  if (e && typeof e === "object" && typeof e.message === "string" && e.message) {
    return e.message;
  }
  if (typeof e === "string" && e) {
    return e;
  }
  return "";
}

function errorCodeOf(body) {
  if (!body || typeof body !== "object") {
    return "";
  }
  var e = body.error;
  return e && typeof e === "object" && typeof e.code === "string" ? e.code : "";
}

function setIf(body, key, value) {
  if (value !== undefined && value !== null && value !== "") {
    body[key] = value;
  }
}

function isArray(v) {
  return Object.prototype.toString.call(v) === "[object Array]";
}
