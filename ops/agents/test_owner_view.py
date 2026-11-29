import contextlib
import datetime as dt
import io
import json
import tempfile
import unittest
from pathlib import Path

from board_status import transition
from owner_view import latest_product_event, render


class OwnerViewTests(unittest.TestCase):
    def test_legacy_progress_replay_timeline_and_decisions(self):
        state = {}
        def report(stage):
            transition(state, stage, "synthetic reason", "check fixture", lambda: None,
                       "https://github.com/finance-lab-project/finance-lab/pull/7", 8)

        for stage in ("dependency", "working", "ci", "waiting", "blocked", "blocked"):
            report(stage)
        now = dt.datetime.now(dt.timezone.utc)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "8.json").write_text(json.dumps(state))
            (root / "heartbeat.json").write_text(json.dumps({"at": now.isoformat()}))
            output = io.StringIO()
            with contextlib.redirect_stdout(output):
                render(root, [8], now, 8)
            history = output.getvalue()
            for stage in ("dependency", "working", "ci", "waiting", "blocked"):
                self.assertEqual(1, history.count(f"  {stage}  "))
            self.assertIn("(fresh)", history)
            self.assertIn("/pull/7/checks", history)
            output = io.StringIO()
            with contextlib.redirect_stdout(output):
                render(root, [8], now + dt.timedelta(hours=1))
            self.assertIn("(stale)", output.getvalue())
            self.assertIn("#8  Maintainer: check fixture", output.getvalue())

    def test_operator_report_supersedes_product_checkpoint_and_ignores_previous_blocker(self):
        from unittest.mock import patch
        import board_status
        import owner_view
        issue = {"number": 8}
        body = (board_status.MARKER + "\n**Sprint status · dependency**\n\nWaiting on #4.\n\n"
                "Next action: Check #4.\n\nResponsible: Release operator\n\n"
                "<details>Next action: old blocker</details>")
        comment = {"body": body, "user": {"login": "anton415"}, "updated_at": "2026-11-29T01:00:00Z"}
        with patch.object(owner_view.worker, "gh", return_value=json.dumps([[comment]])):
            event = owner_view.published_event(issue)
        with tempfile.TemporaryDirectory() as tmp, contextlib.redirect_stdout(io.StringIO()) as out:
            root = Path(tmp)
            (root / "8.json").write_text(json.dumps({"progress": {"stage": "blocked"}}))
            render(root, [8], dt.datetime.now(dt.timezone.utc), operators={8: event})
        self.assertIn("Release operator", out.getvalue())
        self.assertIn("dependency  (Todo)", out.getvalue())
        self.assertNotIn("old blocker", out.getvalue())
        self.assertEqual("Maintainer", owner_view.responsible({"stage": "blocked"}))


    def test_newer_published_release_of_dependency_replaces_stale_local_report(self):
        earlier = dict(stage="dependency", at="2026-11-28T10:00:00+00:00", actor="worker",
                       reason="Waiting on #80", next_action="Check #80.")
        later = dict(stage="queued", at="2026-11-29T15:00:00Z", actor="maintainer",
                     reason="Both prerequisites are closed", next_action="Claim the issue.")
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "86.json").write_text(json.dumps({"progress": earlier}))
            now = dt.datetime.now(dt.timezone.utc)
            with contextlib.redirect_stdout(io.StringIO()) as out:
                render(root, [86], now, published={86: later})
            self.assertIn("Claim the issue.", out.getvalue())
            self.assertNotIn("Waiting on #80", out.getvalue())
            with contextlib.redirect_stdout(io.StringIO()) as out:
                render(root, [86], now, 86, published={86: later})
            self.assertLess(out.getvalue().index("Waiting on #80"), out.getvalue().index("Claim the issue."))
            self.assertIs(later, latest_product_event(later, earlier))
