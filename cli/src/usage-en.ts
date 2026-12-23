/** 英文命令参考。参数名称与中文帮助一致。 */
export const ENGLISH_USAGE = `video-canvas-cli (beta) — Kule CLI

Usage:
  video-canvas-cli <command> [arguments]

Identity and sessions
  login [--base URL] [--web URL] [--name NAME] [--no-open]
    Sign in with device authorization in your browser (30 days by default).
  logout                    Remove local credentials.
  whoami                    Show current identity.
  status                    Show CLI version, site, session and available credits.
  doctor                    Check site health, sign-in, ffmpeg and ffprobe.
  version                   Show CLI version.
  skill path                Show bundled skill directory.
  skill install [--to DIRECTORY]

Canvas
  canvas list [--scope personal|shared|all] [--page N] [--page-size N]
  canvas get <code>
  canvas status <code>      Show permissions, collaboration epoch and confirmed revision.
  canvas rename <code> --title TITLE [--revision N]
  canvas archive <code> [--revision N]
  canvas watch <code> [--since N --epoch E] [--once | --follow MEMBER] [--jsonl]
    --comments-since CURSOR --epoch E
    --tasks
  canvas task list <code> [--limit N]
  canvas presence <code> [--json]
  canvas plan <code> --input FILE [-o FILE]
  canvas apply <code> --plan FILE
  canvas resume <code> --run OPERATION_ID
  canvas op status <code> OPERATION_ID [--epoch N]
  canvas node list|get <code> [NODE]
  canvas node move <code> NODE --at x,y --epoch N --revision N
  canvas node arrange <code> NODE... --mode row|column|grid --epoch N --revision N
  canvas node duplicate <code> NODE --epoch N --revision N [--at x,y]
  canvas node refs <code> NODE [--input FILE --epoch N --revision N]
  canvas edge add|rm <code> EDGE [SOURCE TARGET] --epoch N --revision N
  canvas group add|set|rm <code> GROUP --epoch N --revision N
  canvas comment list|add <code> --node NODE
  canvas mention list <code>
  canvas history list|show|copy <code> [REVISION]
  canvas undo|redo <code> --target REVISION
  canvas collaboration enable|disable <code>
  canvas member list|role|grant <code> [MEMBER_ID]
  canvas share invite|revoke|leave|copy|transfer|receipt <code>
  canvas asset attach|replace|collect <code> NODE --asset-id ID
  canvas output list|select <code> NODE [--output-id ID]
  canvas media inspect <code> NODE | --asset ID [--canvas <code>]  Inspect media with local ffprobe
  canvas media frame|trim <code> NODE --epoch N --revision N -o FILE
  canvas media grid <code> NODE --epoch N --revision N -o DIRECTORY [--rows N --columns N | --input FILE]
  canvas media annotate <code> NODE --epoch N --revision N --input FILE -o PNG
  canvas media stage <code> NODE --file FILE --source-asset ID --epoch N --revision N --op-id ID
  canvas media attach <code> --epoch N --op-id ID
  canvas media outpaint <code> NODE --epoch N --revision N [--left PX --right PX --top PX --bottom PX] -o PNG
  canvas media outpaint-submit <code> NODE --source-asset ID --epoch N --revision N --model KEY --max-credits N --idempotency-key ID
  canvas media separate-voice <code> NODE --source-asset ID --epoch N --revision N --model KEY --max-credits N --idempotency-key ID
  canvas compose <code> (--nodes NODE,... | --node NODE) --epoch E --revision N --op-id ID [--wait]
  canvas compose-status|compose-cancel <code> --job ID --epoch E
  canvas automation issue <code> --scope read|edit|generate --output FILE [--hours N] [--budget-credits N]
  canvas automation list|revoke <code> [ID]
  canvas character|director|storyboard get|set <code> NODE [--input FILE --revision N]
  canvas director scene get|apply <code> NODE [--epoch E --revision N --input FILE]
  canvas character generate <code> NODE --kind image|voice|image-and-voice --max-credits N
  canvas storyboard split <code> NODE --script-file FILE --mode append|replace --max-credits N
    Use --budget-key ID --budget-credits N to share a cumulative credit limit across requests.
  canvas storyboard status|wait <code> JOB
  canvas storyboard shot list|add|set|move|rm <code> NODE [SHOT]
  canvas create --title TITLE [--payload FILE]
  canvas import FILE.json
  canvas export <code> [-o FILE] [--force]
    -o is equivalent to --output. Use - for stdout and --force to overwrite a file.
  canvas graph <code> [-o FILE]
  canvas save <code> --payload FILE --revision N
    Use the graph and base revision returned by canvas graph. Confirm removal of existing nodes.

Canvas node editing (requires terminal confirmation)
  canvas node add <code> --kind script|image|video|audio [--label TITLE] [--text TEXT] [--prompt PROMPT] [--model MODEL] [--at x,y]
    On a shared canvas, omit --at to place the node to the right of existing content.
  canvas node set <code> NODE [--label TITLE] [--text TEXT] [--prompt PROMPT] [--model MODEL]
  canvas node rm <code> NODE [NODE...]
    Submit changes using optimistic revision locking.

Assets
  asset download ID [--canvas <code>] -o FILE
  asset upload FILE
    Upload local images, videos or audio. Use the returned asset ID with generate --ref-*.
  asset filing targets
  asset filing check --model KEY (--asset-id ID | --asset-ids ID,ID)
  asset filing preview|submit [--model KEY] [--channel KEY]...
    [--asset-id ID | --asset-ids ID,ID] (--new-human NAME | --human-id ID | --image ID=NAME ...) [--request-key KEY]
    At most 20 images per batch. Submit requires a request key.
  asset filing list [--source library|generated|records] [--model KEY]
    [--status all|filed|unfiled|missing|pending|failed] [--cursor CURSOR] [--limit N]
  asset filing batches [--status all|running|attention|finished] [--before CURSOR]
  asset filing status BATCH_ID [--wait] [--timeout 600] [--interval 3]
  asset filing pause|resume|retry|refresh|export BATCH_ID

Models and credits
  model list [--kind image|video|audio|text]
  model show MODEL_KEY
  credits

Generation
  generate image|video|audio|text --model MODEL_KEY [--canvas CODE --node NODE]
    [--prompt PROMPT] [--param NAME=VALUE]... [--input '<json>'|@FILE|-]
    [--ref-image ID]... [--ref-video ID]... [--ref-audio ID]...
    [--require-filed-image ID]...
    [--first-frame ID [--last-frame ID]]
    [--count 1] [--wait] [--timeout 600] [--interval 3] [--idempotency-key KEY]
    Retry uncertain submissions with the same idempotency key to avoid duplicate charges.

Generation tasks
  task get <id|task_ref>
  task cancel <id|task_ref>
  task wait <id|task_ref> [--timeout 600] [--interval 3]

Canvas Agent
  agent run CODE --message "Regenerate S03 as a 10-second video" [--selection NODE,NODE]
    [--attach ID] [--budget CREDITS] [--session ID] [--watch] [--interval 2] [--timeout 600]
  agent sessions CODE
  agent history SESSION [--before SEQ] [--limit N]
  agent events SESSION [--after SEQ]
  agent approve APPROVAL [--session ID] [--items 0,1] [--reject] [--answer TEXT]
    Preview approval items and confirm in the terminal.
  agent cancel RUN
  agent interject RUN --message MESSAGE [--attach ID]
  agent resume RUN [--add-budget CREDITS]
  agent undo RUN

Drama (read-only and task control)
  drama list [--keyword KEYWORD] [--page N] [--page-size N]
  drama get CODE [--episodes 10]  (0 means all)
  drama units CODE [--from 1] [--to 20]
  drama unit CODE UNIT
  drama jobs CODE [--active]
  drama job-cancel CODE --job ID

Run traces (specify agent-trace using --script or VC_AGENT_TRACE)
  trace pull [--since 7d] [--feedback down] ...
  trace show <run_id>
  trace compare --by harness_key [--since 30d]

Global options
  VC_LOCALE=en-US   Use English UI and API messages (default: Chinese).
  --json            Output one JSON line ({ok,data} / {ok:false,error}).
  --base URL        API URL (or VC_API_BASE). Sign in again when switching sites.
  --no-update-check Skip GitHub update checks (or VC_NO_UPDATE_CHECK=1).

Exit codes: 0 success, 1 service or network error, 2 usage error,
3 wait timeout, 4 project creation or node edit canceled.

Beta channel. Output and messages may change.
Upgrade hints and login authorization URLs go to stderr. With --json, stdout is reserved for the final JSON line.`;
