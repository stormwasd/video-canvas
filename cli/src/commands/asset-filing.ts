import { APIError, encodeUnsignedInteger, request } from "../client.ts";
import type { Args, Ctx, Flags } from "../types.ts";
import { boolFlag, intFlag, listFlag, stringFlag } from "./args.ts";
import { baseOf, emit, requireToken, sleep } from "./shared.ts";

const batchPath = "/virtual-human-filings/batches";
const usage =
  "用法：vc asset filing check|preview|submit|list|targets|batches|status|pause|resume|retry|refresh|export";
const maxBatch = 20;
const batchActions = new Set(["status", "pause", "resume", "retry", "refresh", "export"]);
const waiting = new Set([
  "queued",
  "sending",
  "retrying",
  "processing",
  "confirmation_pending",
  "submitting",
  "pending",
]);

type Access = { base: string; token: string };

interface FilingRow {
  asset_id: string;
  channel?: string;
  name?: string;
  state: string;
  reason?: string;
  can_refresh?: boolean;
}

interface FilingCheck {
  supported: boolean;
  channel: string;
  site?: string;
  images: FilingRow[];
}

interface FilingBatch {
  id: string;
  paused?: boolean;
  items: FilingRow[];
}

interface FilingAsset {
  id: string | number;
  file_name?: string;
}

interface ImageCandidate {
  asset: FilingAsset | null;
  name?: string;
}

interface HumanImage extends ImageCandidate {
  id: string;
  status: string;
  phase?: string;
  filings?: { channel: string; status: string; phase?: string }[];
}

interface HumanLibrary {
  filing_ready: boolean;
  filing_channels: { key: string; site: string }[];
  items: { id: string; name: string; images: HumanImage[] }[];
}

function readHumans(access: Access) {
  return request<HumanLibrary>({ ...access, path: "/virtual-humans", exactIntegers: true });
}

async function showTargets(ctx: Ctx, access: Access) {
  const library = await readHumans(access);
  const channels = library.filing_channels;
  const humans = library.items.map(({ id, name, images }) => ({
    id,
    name,
    image_count: images.length,
  }));
  const channelLines = channels.map(({ key, site }) => `${key}  ${site}`);
  const humanLines = humans.map(
    ({ id, name, image_count }) => `${id}  ${name}  ${image_count} 张图`,
  );
  emit(
    ctx,
    { filing_ready: library.filing_ready, channels, humans },
    [
      "可选备案渠道",
      channelLines.join("\n") || "暂无可选渠道",
      "已有真人",
      humanLines.join("\n") || "暂无已有真人",
    ].join("\n"),
  );
}

type ImageRecord = Omit<HumanImage, "asset" | "name"> & { human_id: string; human_name: string };

function humanImageRecords(library: HumanLibrary) {
  const records = new Map<string, ImageRecord>();
  const candidates: ImageCandidate[] = [];
  for (const human of library.items) {
    for (const { asset, ...image } of human.images) {
      if (!asset) continue;
      records.set(String(asset.id), { ...image, human_id: human.id, human_name: human.name });
      candidates.push({ asset, name: human.name });
    }
  }
  return { records, candidates };
}

async function checkImagePage(access: Access, model: string, ids: string[]) {
  const states = new Map<string, string>();
  let channel: string | undefined;
  let site: string | undefined;
  for (let offset = 0; offset < Math.max(ids.length, 1); offset += maxBatch) {
    const group = ids.slice(offset, offset + maxBatch);
    const check = requireSupported(await checkModel(access, model, group));
    if (channel !== undefined && (channel !== check.channel || site !== check.site)) {
      throw new APIError(-1, "查询期间模型备案渠道发生变更，请重新查询本页", 409);
    }
    channel = check.channel;
    site = check.site;
    for (const row of check.images) states.set(row.asset_id, row.state);
    if (group.some((id) => !states.has(id))) {
      throw new APIError(-1, "模型备案检查的逐图结果不完整，请重新查询本页", 502);
    }
  }
  return { channel, states };
}

async function listImages(ctx: Ctx, flags: Flags, access: Access) {
  const status = choice(
    flags,
    "status",
    ["all", "filed", "unfiled", "missing", "pending", "failed"],
    "all",
  );
  const source = choice(flags, "source", ["library", "generated", "records"], "library");
  const model = option(flags, "model");
  const cursor = option(flags, "cursor");
  const limit = intFlag(flags, "limit", 40, { max: 100 });
  if (flags.channel !== undefined) invalid("按渠道判定时请使用 --model KEY");
  if (source === "records" && (cursor || flags.limit !== undefined)) {
    invalid("真人库备案记录一次返回全部结果，不接受 --cursor 或 --limit");
  }
  const { records, candidates } = humanImageRecords(await readHumans(access));
  const page =
    source === "records"
      ? { items: candidates, next_cursor: "" }
      : await request<{ items: ImageCandidate[]; next_cursor: string }>({
          ...access,
          path: source === "library" ? "/asset-library/items" : "/assets/generated",
          query: {
            kind: "image",
            folder_id: source === "library" ? "all" : undefined,
            cursor,
            limit,
          },
          exactIntegers: true,
        });
  const entries = new Map<string, string | undefined>();
  for (const { asset, name } of page.items) {
    if (asset) entries.set(String(asset.id), name || asset.file_name);
  }
  const result = model ? await checkImagePage(access, model, [...entries.keys()]) : undefined;
  const items = [...entries]
    .map(([asset_id, name]) => {
      const record = records.get(asset_id);
      const state = result?.states.get(asset_id) ?? record?.status ?? "missing";
      return { asset_id, name, state, channel: result?.channel, record };
    })
    .filter(({ state }) => matchesImageStatus(status, state));
  const scope = { library: "个人资产库", generated: "生成历史", records: "真人库" }[source];
  emit(
    ctx,
    { source, status, model, channel: result?.channel, items, next_cursor: page.next_cursor },
    [
      `${scope}图片 · ${result ? `模型 ${model} · 渠道 ${result.channel}` : "全部备案渠道"}`,
      items.map(formatRow).join("\n") || "本页没有匹配的图片",
      page.next_cursor && `下一页 --cursor ${page.next_cursor}`,
    ]
      .filter(Boolean)
      .join("\n"),
  );
}

function matchesImageStatus(status: string, state: string): boolean {
  switch (status) {
    case "all":
      return true;
    case "filed":
      return state === "active";
    case "unfiled":
      return state !== "active" && state !== "unavailable";
    default:
      return state === status;
  }
}

export async function assetFiling(ctx: Ctx, args: Args): Promise<void> {
  const [action, batchID, extra] = args.positional;
  if (!action || extra || (batchActions.has(action) ? !batchID : batchID)) invalid(usage);
  const access = { base: baseOf(ctx), token: requireToken(ctx) };
  if (batchID) return runBatchAction(ctx, args, access, action, batchID);
  switch (action) {
    case "check":
      return showCheck(ctx, args.flags, access);
    case "preview":
    case "submit":
      return prepareBatch(ctx, args.flags, access, action);
    case "list":
      return listImages(ctx, args.flags, access);
    case "targets":
      return showTargets(ctx, access);
    case "batches":
      return listBatches(ctx, args.flags, access);
    default:
      return invalid(usage);
  }
}

function invalid(message: string): never {
  throw new APIError(-1, message, 2);
}

function option(flags: Flags, key: string): string | undefined {
  if (flags[key] === undefined) return;
  const value = stringFlag(flags, key, usage);
  if (!value.trim()) invalid(`--${key} 不能为空`);
  return value;
}

function choice(flags: Flags, key: string, values: string[], fallback: string): string {
  const value = option(flags, key) ?? fallback;
  if (!values.includes(value)) invalid(`--${key} 可选值：${values.join("、")}`);
  return value;
}

function valuesOf(flags: Flags, key: string): string[] {
  const value = flags[key];
  if (value === undefined) return [];
  return (Array.isArray(value) ? value : [value]).map((entry) => {
    if (typeof entry !== "string" || !entry.trim()) invalid(`--${key} 需要值`);
    return entry.trim();
  });
}

function selectedImages(flags: Flags, allowNamed: boolean) {
  const named = valuesOf(flags, "image");
  const single = option(flags, "asset-id");
  if (named.length && (!allowNamed || single || flags["asset-ids"] !== undefined)) {
    invalid("--image ID=名称 仅用于逐图归属，不能与 --asset-id 或 --asset-ids 同用");
  }
  const ids = [...(single ? [single] : []), ...listFlag(flags, "asset-ids")];
  const images = named.length
    ? named.map((value) => {
        const separator = value.indexOf("=");
        if (separator <= 0) invalid("--image 格式为 ID=名称");
        const id = value.slice(0, separator).trim();
        const name = value.slice(separator + 1).trim();
        if (!name || [...name].length > 30) invalid("逐图归属的名称须为 1 至 30 个字符");
        return { id, name };
      })
    : ids.map((id) => ({ id, name: undefined }));
  if (!images.length || images.length > maxBatch) invalid(`每批请选择 1 至 ${maxBatch} 张图片`);
  if (new Set(images.map(({ id }) => id)).size !== images.length) invalid("素材 ID 重复");
  return images.map(({ id, name }) => ({ id, name, encoded: encodeUnsignedInteger(id) }));
}

function checkModel(access: Access, modelKey: string, assetIDs: string[]) {
  return request<FilingCheck>({
    ...access,
    method: "POST",
    path: "/generation-tasks/filing-check",
    body: { model_key: modelKey, asset_ids: assetIDs },
  });
}

function requireSupported(check: FilingCheck) {
  if (!check.supported) {
    throw new APIError(69015, "该模型渠道不支持备案引用", 409, undefined, false, check);
  }
  return check;
}

async function showCheck(ctx: Ctx, flags: Flags, access: Access) {
  if (flags.channel !== undefined) invalid("check 使用 --model KEY 解析目标渠道");
  const model = option(flags, "model") ?? invalid("check 需要 --model KEY");
  const images = selectedImages(flags, false);
  const check = await checkModel(
    access,
    model,
    images.map(({ id }) => id),
  );
  emit(
    ctx,
    check,
    check.supported
      ? [`模型 ${model} · 渠道 ${check.channel}`, ...check.images.map(formatRow)].join("\n")
      : "该模型渠道不支持备案引用",
  );
}

async function prepareBatch(ctx: Ctx, flags: Flags, access: Access, action: "preview" | "submit") {
  const images = selectedImages(flags, true);
  const newHuman = option(flags, "new-human");
  const existingHuman = option(flags, "human-id");
  const each = images.some(({ name }) => name !== undefined);
  if (Number(each) + Number(Boolean(newHuman)) + Number(Boolean(existingHuman)) !== 1) {
    invalid("请选择一种归属：--new-human 名称、--human-id 真人编号 或 --image ID=名称");
  }
  if (newHuman && [...newHuman.trim()].length > 30) invalid("真人名称最多 30 个字符");
  const requestKey =
    action === "submit"
      ? (option(flags, "request-key") ?? invalid("submit 需要 --request-key KEY"))
      : undefined;
  if (requestKey && [...requestKey].length > 80) invalid("--request-key 最多 80 个字符");
  const model = option(flags, "model");
  const channels = valuesOf(flags, "channel");
  if (!model && !channels.length) invalid("请选择 --model KEY 或至少一个 --channel KEY");
  if (channels.length > 16 || (model && channels.length > 1))
    invalid("模型只能绑定一个渠道，显式提交最多选择 16 个渠道");
  if (
    channels.some((channel) => [...channel].length > 64) ||
    new Set(channels).size !== channels.length
  )
    invalid("渠道编号超长或重复");
  if (model && !channels.length) {
    const check = requireSupported(
      await checkModel(
        access,
        model,
        images.map(({ id }) => id),
      ),
    );
    channels.push(check.channel);
  }
  const body = {
    mode: each ? "each" : newHuman ? "new" : "existing",
    name: newHuman,
    human_id: existingHuman,
    channels,
    model_key: model,
    request_key: requestKey,
    items: images.map(({ encoded, name }) => ({ asset_id: encoded, name })),
  };
  if (action === "preview") {
    const rows = await request<FilingRow[]>({
      ...access,
      method: "POST",
      path: `${batchPath}/preview`,
      body,
    });
    emit(ctx, rows, [`备案预检 · 渠道 ${channels.join("、")}`, ...rows.map(formatRow)].join("\n"));
    return;
  }
  const batch = await request<FilingBatch>({ ...access, method: "POST", path: batchPath, body });
  emit(ctx, batch, formatBatch(batch));
}

async function runBatchAction(
  ctx: Ctx,
  args: Args,
  access: Access,
  action: string,
  batchID: string,
) {
  if (!/^[a-zA-Z0-9_-]+$/.test(batchID)) invalid("请提供有效的备案批次编号");
  const path = `${batchPath}/${batchID}`;
  if (action === "status") return showStatus(ctx, args, access, batchID);
  if (action === "export") {
    const report = await request<string>({ ...access, path: `${path}/export` });
    emit(ctx, report, report);
    return;
  }
  const batch = await request<FilingBatch>({
    ...access,
    method: "POST",
    path: `${path}/actions/${action}`,
  });
  emit(ctx, batch, formatBatch(batch));
}

async function listBatches(ctx: Ctx, flags: Flags, access: Access) {
  const status = choice(flags, "status", ["all", "running", "attention", "finished"], "all");
  const before = option(flags, "before");
  const page = await request<{ items: FilingBatch[]; before?: string }>({
    ...access,
    path: batchPath,
    query: { status, before },
  });
  emit(
    ctx,
    page,
    [
      page.items.map(formatBatch).join("\n\n") || "本页没有匹配的备案批次",
      page.before && `下一页 --before ${page.before}`,
    ]
      .filter(Boolean)
      .join("\n"),
  );
}

const stateLabels: Record<string, string> = {
  active: "已备案",
  missing: "无备案记录",
  pending: "备案中",
  failed: "备案失败",
  target_changed: "备案目标已变更",
  unavailable: "素材不可用",
  ready: "可提交",
  skipped: "已跳过",
  paused: "已暂停",
  queued: "排队中",
  sending: "提交中",
  submitting: "提交中",
  retrying: "重试中",
  processing: "审核中",
  confirmation_pending: "待确认",
  removed: "已移除",
};

function formatRow(row: FilingRow): string {
  const parts = [row.asset_id, row.name, row.channel, stateLabels[row.state] ?? row.state];
  if (row.reason) parts.push(`(${row.reason})`);
  if (row.can_refresh) parts.push("可再次查询");
  return parts.filter(Boolean).join("  ");
}

function formatBatch(batch: FilingBatch): string {
  return [
    `备案批次 ${batch.id}${batch.paused ? " · 已暂停" : ""}`,
    ...batch.items.map(formatRow),
  ].join("\n");
}

async function showStatus(ctx: Ctx, args: Args, access: Access, batchID: string) {
  const wait = boolFlag(args.flags, "wait");
  const timeout = intFlag(args.flags, "timeout", 600, { max: 86400 });
  const interval = intFlag(args.flags, "interval", 3, { max: 3600 });
  const deadline = Date.now() + timeout * 1000;
  const signal = wait ? AbortSignal.timeout(timeout * 1000) : undefined;
  let batch: FilingBatch | undefined;
  while (!signal || Date.now() < deadline) {
    try {
      batch = await request<FilingBatch>({ ...access, path: `${batchPath}/${batchID}`, signal });
    } catch (error) {
      if (!signal?.aborted) throw error;
      break;
    }
    const unsettled = batch.items.some((row) => waiting.has(row.state) && !row.can_refresh);
    if (!wait || batch.paused || !unsettled) {
      emit(ctx, batch, formatBatch(batch));
      return;
    }
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    // 到截止时间前不足一个轮询间隔时，等到截止后返回最后一次进度。
    // 定时器可能提前醒，继续循环会在超时前多查一次。
    if (remaining <= interval * 1000) {
      await sleep(remaining);
      break;
    }
    await sleep(interval * 1000);
  }
  throw new APIError(
    -1,
    `等待超时，可继续查询批次 ${batchID}`,
    408,
    3,
    false,
    batch ?? { id: batchID },
  );
}
