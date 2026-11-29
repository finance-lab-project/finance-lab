"""Read the private product worker checkpoints and show owner actions."""
import argparse
import datetime as dt
import json
import re

import board_status
import worker


def responsible(event):
    return event.get("unblocker") or board_status.UNBLOCKER[event["stage"]]


def operator_event(issue):
    path = worker.endpoint(f"issues/{issue['number']}/comments")
    pages = json.loads(worker.gh("api", "--paginate", "--slurp", path))
    for page in pages:
        for comment in page:
            body = comment["body"]
            if comment["user"]["login"] != worker.OWNER or not body.startswith(board_status.MARKER):
                continue
            current = body.split("<details>", 1)[0]
            stage = re.search(r"^\*\*Sprint status · ([\w-]+)\*\*$", current, re.M)
            if not stage or stage[1] not in board_status.COLUMNS:
                continue
            reason = current[stage.end():].split("Next action:", 1)[0].strip()
            def field(label):
                match = re.search(r"^" + label + r": (.+)$", current, re.M)
                return match[1].strip() if match else "See issue status comment"
            pr = re.search(r"\[Pull request\]\((https://[^)]+)\)", current, re.I)
            return dict(stage=stage[1], at=comment["updated_at"], actor=worker.OWNER,
                        reason=reason, next_action=field("Next action"), unblocker=field("Responsible"),
                        pr=pr[1] if pr else None)
    return None


def show_event(event):
    stage = event["stage"]
    print(f"  {event['at']}  {stage}  ({board_status.COLUMNS[stage]})")
    print(f"  Reported by {event['actor']} | Responsible: {responsible(event)}")
    print(f"  {event['reason']}\n  Next: {event['next_action']}")
    pr = event.get("pr")
    if pr and re.fullmatch(r"https://github\.com/" + re.escape(worker.REPO) + r"/pull/[1-9][0-9]*", pr):
        print(f"  {pr}  {pr}/checks")


def render(root, numbers, now, timeline=None, operators=None):
    heartbeat = root / "heartbeat.json"
    if heartbeat.exists():
        at = dt.datetime.fromisoformat(json.loads(heartbeat.read_text())["at"])
        age = now - at
        status = "fresh" if dt.timedelta() <= age <= dt.timedelta(minutes=15) else "stale"
        print(f"Last product worker poll: {at.isoformat()} ({status})")
    else:
        print("Last product worker poll: unknown")
    decisions = []
    for number in sorted(numbers):
        path = root / f"{number}.json"
        state = json.loads(path.read_text()) if path.exists() else {}
        is_operator = number in (operators or {})
        event = operators[number] if is_operator else state.get("progress")
        print(f"\nhttps://github.com/{worker.REPO}/issues/{number}")
        if timeline is not None:
            for prior in state.get("history", []):
                show_event(prior)
        if is_operator:
            print("  Operator status from issue comment. Operator heartbeat unavailable.")
            if timeline is not None and state.get("progress"):
                show_event(state["progress"])
        if not event:
            print("  Awaiting controller report")
            continue
        show_event(event)
        if board_status.COLUMNS[event["stage"]] == "Blocked":
            decisions.append(f"#{number}  {responsible(event)}: {event['next_action']}")
    if timeline is None:
        print("\nHuman decisions")
        print("\n".join(decisions) or "None reported")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--timeline", type=int, help="View retained reports for one issue")
    args = parser.parse_args()
    operators = {}
    if args.timeline is None:
        pages = json.loads(worker.gh("api", "--paginate", "--slurp", worker.endpoint(
            f"issues?state=open&creator={worker.OWNER}&per_page=100")))
        today = dt.datetime.now(dt.timezone(dt.timedelta(hours=3))).date()
        numbers = []
        for page in pages:
            for issue in page:
                for lane in worker.START_FIELDS:
                    if worker.eligible(issue, today, lane):
                        numbers.append(issue["number"])
                        if lane != "product":
                            operators[issue["number"]] = operator_event(issue)
                        break
    else:
        if args.timeline < 1:
            parser.error("Issue number must be positive")
        numbers = [args.timeline]
        issue = worker.api(worker.endpoint(f"issues/{args.timeline}"))
        headings = worker.START_HEADING.findall((issue.get("body") or "").replace("\r", ""))
        if issue["user"]["login"] == worker.OWNER and headings in (
                [worker.START_FIELDS["infrastructure"]], [worker.START_FIELDS["release"]]):
            operators[args.timeline] = operator_event(issue)
    render(worker.ROOT, numbers, dt.datetime.now(dt.timezone.utc), args.timeline, operators)


if __name__ == "__main__":
    main()
