#!/usr/bin/env python3
"""Interactive click-through for the AI Engineer Coach OpenCode Desktop plugin.

Launches a background, non-activating OpenCode Desktop window against the running
local server, drives it through Rune's JSON-RPC inspect socket, checks every page
and key interaction, and captures screenshots/report artifacts.

Usage:
    python3 scripts/qa/coach_clickthrough.py [--out /tmp/opencode/coach-qa]
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PLUGIN_DIR = ROOT / "packages" / "opencode-plugin"
TMP_ROOT = Path("/tmp/opencode")
TITLEBAR_KEY = "plugin-titlebar-ai-engineer-coach.coach"


class QaError(RuntimeError):
    pass


class RuneClient:
    def __init__(self, path: Path):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.settimeout(20)
        self.sock.connect(str(path))
        self.file = self.sock.makefile("rwb", buffering=0)
        self.next_id = 0

    def call(self, method: str, params: dict | None = None, timeout: float = 20) -> dict:
        self.sock.settimeout(timeout)
        self.next_id += 1
        request = {"jsonrpc": "2.0", "id": self.next_id, "method": method}
        if params is not None:
            request["params"] = params
        self.file.write((json.dumps(request) + "\n").encode())
        line = self.file.readline()
        if not line:
            raise QaError(f"inspect socket closed during {method}")
        response = json.loads(line)
        if "error" in response:
            error = response["error"]
            message = error.get("message", str(error)) if isinstance(error, dict) else str(error)
            raise QaError(f"{method}: {message}")
        return response.get("result", {})

    def close(self) -> None:
        try:
            self.file.close()
        finally:
            self.sock.close()


def prepare_isolated_home() -> Path:
    home = Path(tempfile.mkdtemp(prefix="coach-qa-", dir=str(TMP_ROOT)))
    for sub in ("config/opencode", "data/opencode", "state/opencode", "cache/opencode"):
        (home / sub).mkdir(parents=True, exist_ok=True)

    user_home = Path.home()
    copies = [
        (user_home / ".config" / "opencode" / "service.json", home / "config/opencode/service.json"),
        (
            user_home / ".local" / "state" / "opencode" / "service.json",
            home / "state/opencode/service.json",
        ),
    ]
    found = False
    for src, dst in copies:
        if src.exists():
            shutil.copy2(src, dst)
            found = True
    if not found:
        raise QaError(
            "No OpenCode service.json found. Start OpenCode Desktop / the local server first."
        )
    return home


def isolated_env(home: Path) -> dict[str, str]:
    env = os.environ.copy()
    env.update(
        {
            "XDG_CONFIG_HOME": str(home / "config"),
            "XDG_DATA_HOME": str(home / "data"),
            "XDG_STATE_HOME": str(home / "state"),
            "XDG_CACHE_HOME": str(home / "cache"),
        }
    )
    return env


def find_app(app_arg: str | None) -> str:
    candidates = [
        app_arg,
        os.environ.get("OPENCODE_DESKTOP"),
        "/usr/bin/opencode",
        shutil.which("opencode-desktop"),
        shutil.which("opencode"),
    ]
    for candidate in candidates:
        if candidate and Path(candidate).exists():
            return candidate
    raise QaError("OpenCode Desktop binary not found; pass --app /path/to/opencode")


def wait_for_socket(proc: subprocess.Popen, sock: Path, log_path: Path, timeout: float = 30) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        if proc.poll() is not None:
            tail = ""
            try:
                tail = log_path.read_text(errors="replace")[-2000:]
            except OSError:
                pass
            raise QaError(f"OpenCode Desktop exited early ({proc.returncode})\n{tail}")
        if sock.exists():
            return
        time.sleep(0.15)
    raise QaError(f"Timed out waiting for inspect socket {sock}")


def texts(elements: list[dict]) -> list[str]:
    out: list[str] = []
    for el in elements:
        for key in ("text", "label"):
            value = el.get(key)
            if isinstance(value, str):
                out.append(value)
    return out


def keys(elements: list[dict]) -> set[str]:
    return {el["key"] for el in elements if isinstance(el.get("key"), str)}


def assert_no_harness(elements: list[dict], where: str) -> None:
    bad: list[str] = []
    for value in texts(elements):
        if "Harness" in value or value.strip() in ("harness", "harnesses"):
            bad.append(value)
    if "filter-harness" in keys(elements):
        bad.append("filter-harness control")
    for key in keys(elements):
        if key.startswith("harness-") or key == "filter-harness":
            bad.append(key)
    if bad:
        raise QaError(f"Harness leaked into {where}: {bad[:5]}")


def assert_no_copilot(elements: list[dict], where: str) -> None:
    bad = [value for value in texts(elements) if "copilot" in value.lower()]
    if bad:
        raise QaError(f"Copilot wording leaked into {where}: {bad[:5]}")


def contains_any(values: list[str], needles: list[str]) -> bool:
    for value in values:
        if any(needle in value for needle in needles):
            return True
    return False


def find_by_key(client: RuneClient, window: str, key: str) -> dict | None:
    result = client.call("find", {"window": window, "key": key})
    return result if result.get("matched") else None


def click_key(client: RuneClient, window: str, key: str, timeout: float = 12) -> dict:
    deadline = time.time() + timeout
    last_error: Exception | None = None
    while time.time() < deadline:
        found = find_by_key(client, window, key)
        if found:
            try:
                result = client.call(
                    "action",
                    {
                        "revision": found["revision"],
                        "window": window,
                        "key": key,
                        "action": "click",
                    },
                )
                if result.get("dispatched"):
                    return result
                last_error = QaError(f"click on {key} was not dispatched")
            except QaError as error:
                last_error = error
                if "declined action" not in str(error) and "stale tree revision" not in str(error):
                    raise
        time.sleep(0.15)
    raise QaError(f"Could not click {key}: {last_error or 'element not found'}")


def click_key_prefix(client: RuneClient, window: str, prefix: str, timeout: float = 12) -> str:
    deadline = time.time() + timeout
    last_error: Exception | None = None
    while time.time() < deadline:
        try:
            _, elements = get_tree(client, window)
        except QaError:
            time.sleep(0.25)
            continue
        match = next(
            (
                el
                for el in elements
                if isinstance(el.get("key"), str) and el["key"].startswith(prefix)
            ),
            None,
        )
        if match:
            key = match["key"]
            found = find_by_key(client, window, key)
            if found:
                try:
                    result = client.call(
                        "action",
                        {
                            "revision": found["revision"],
                            "window": window,
                            "key": key,
                            "action": "click",
                        },
                    )
                    if result.get("dispatched"):
                        return key
                    last_error = QaError(f"click on {key} was not dispatched")
                except QaError as error:
                    last_error = error
                    if "declined action" not in str(error) and "stale tree revision" not in str(error):
                        raise
        time.sleep(0.15)
    raise QaError(f"Could not click element with key prefix {prefix}: {last_error or 'not found'}")


def scroll_key_into_view(client: RuneClient, window: str, key: str, timeout: float = 12) -> dict:
    deadline = time.time() + timeout
    last_error: Exception | None = None
    while time.time() < deadline:
        found = find_by_key(client, window, key)
        if found:
            try:
                result = client.call(
                    "action",
                    {
                        "revision": found["revision"],
                        "window": window,
                        "key": key,
                        "action": "scrollIntoView",
                    },
                )
                if result.get("dispatched"):
                    return result
            except QaError as error:
                last_error = error
                if "declined action" not in str(error) and "stale tree revision" not in str(error):
                    raise
        time.sleep(0.15)
    raise QaError(f"Could not scroll {key} into view: {last_error or 'element not found'}")


def get_tree(client: RuneClient, window: str) -> tuple[dict, list[dict]]:
    result = client.call("tree", {"window": window})
    tree = result.get("tree", {})
    return tree, tree.get("elements", [])


def wait_tree(
    client: RuneClient,
    window: str,
    predicate,
    description: str,
    timeout: float = 25,
) -> list[dict]:
    deadline = time.time() + timeout
    last: list[dict] = []
    while time.time() < deadline:
        try:
            _, last = get_tree(client, window)
        except QaError:
            time.sleep(0.25)
            continue
        if predicate(last):
            return last
        time.sleep(0.25)
    all_texts = texts(last)
    sample = all_texts[:20] + ["…"] + all_texts[-40:]
    raise QaError(f"Timed out waiting for {description}; last texts: {sample}")


def wait_page(
    client: RuneClient,
    window: str,
    needles: list[str],
    page: str,
    timeout: float = 25,
    check_copilot: bool = True,
) -> list[dict]:
    elements = wait_tree(
        client,
        window,
        lambda els: contains_any(texts(els), needles),
        f"{page} content",
        timeout=timeout,
    )
    assert_no_harness(elements, page)
    if check_copilot:
        assert_no_copilot(elements, page)
    return elements


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--app", help="OpenCode Desktop binary (default: auto-detect)")
    parser.add_argument("--out", default=str(TMP_ROOT / "coach-qa"), help="Artifact output directory")
    parser.add_argument("--size", default="1400x900", help="Window size WxH")
    parser.add_argument("--socket", default=str(TMP_ROOT / "coach-clickthrough.sock"))
    parser.add_argument("--no-snapshots", action="store_true", help="Skip PNG snapshots")
    parser.add_argument("--keep-home", action="store_true", help="Keep temporary isolated XDG home")
    parser.add_argument(
        "--allow-llm-errors",
        action="store_true",
        help="Accept a clear error state for LLM-backed actions instead of requiring a model response",
    )
    args = parser.parse_args()

    TMP_ROOT.mkdir(parents=True, exist_ok=True)
    try:
        viewport_height = int(args.size.lower().split("x", 1)[1])
    except (IndexError, ValueError):
        viewport_height = 900
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    log_path = out_dir / "app.log"
    sock = Path(args.socket)
    try:
        sock.unlink()
    except FileNotFoundError:
        pass

    home = prepare_isolated_home()
    app = find_app(args.app)
    checks: list[str] = []
    snapshots: list[dict] = []
    report: dict = {
        "ok": False,
        "startedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "app": app,
        "plugin": str(PLUGIN_DIR),
        "checks": checks,
        "snapshots": snapshots,
    }

    log_file = log_path.open("wb")
    proc = subprocess.Popen(
        [
            app,
            "--plugin-dir",
            str(PLUGIN_DIR),
            "--inspect-background",
            "--inspect-socket",
            str(sock),
            "--size",
            args.size,
        ],
        cwd=str(ROOT),
        env=isolated_env(home),
        stdout=log_file,
        stderr=subprocess.STDOUT,
        start_new_session=True,
    )
    client: RuneClient | None = None
    try:
        wait_for_socket(proc, sock, log_path)
        client = RuneClient(sock)
        hello = client.call("hello")
        main_window = hello.get("defaultWindow") or "main"
        report["mainWindow"] = main_window

        # Wait for the plugin titlebar contribution.
        deadline = time.time() + 25
        while time.time() < deadline:
            if find_by_key(client, main_window, TITLEBAR_KEY):
                break
            time.sleep(0.25)
        else:
            raise QaError("Coach titlebar item did not appear (plugin GUI not loaded?)")
        checks.append("plugin titlebar item appears")

        # Open Coach. Without a routed session this opens the detached dashboard window.
        click_key(client, main_window, TITLEBAR_KEY)
        time.sleep(1.0)

        coach_window = None
        deadline = time.time() + 25
        while time.time() < deadline and coach_window is None:
            windows = client.call("hello").get("windows", [])
            for window in windows:
                key = window.get("key")
                if not key:
                    continue
                try:
                    _, elements = get_tree(client, key)
                except QaError:
                    continue
                window_texts = texts(elements)
                if any("analyzes local OpenCode data only" in t for t in window_texts):
                    raise QaError(
                        "Coach window is showing the remote-only notice. "
                        "Make sure the local OpenCode server/service is running."
                    )
                if "nav-dashboard" in keys(elements):
                    coach_window = key
                    break
            if coach_window is None:
                time.sleep(0.25)
        if coach_window is None:
            raise QaError("Coach dashboard window/panel did not appear after clicking titlebar")
        report["coachWindow"] = coach_window
        checks.append("titlebar click opens Coach dashboard window")

        def snap(name: str) -> None:
            if args.no_snapshots:
                return
            path = out_dir / f"{name}.png"
            path.unlink(missing_ok=True)  # Rune snap does not overwrite existing files
            result = client.call(
                "snap", {"window": coach_window, "path": str(path)}, timeout=30
            )
            snapshots.append(
                {
                    "name": name,
                    "path": str(path),
                    "width": result.get("width"),
                    "height": result.get("height"),
                }
            )

        def nav(page: str) -> None:
            click_key(client, coach_window, f"nav-{page}")

        # Dashboard
        elements = wait_page(
            client,
            coach_window,
            ["Practice Scores"],
            "dashboard",
        )
        wait_tree(
            client,
            coach_window,
            lambda els: any("Top Workspaces by Requests" in t for t in texts(els)),
            "dashboard data",
            timeout=30,
        )
        assert_no_harness(elements, "dashboard")
        if any("Harness" in t for t in texts(elements)):
            raise QaError("Dashboard contains harness text")
        checks.append("dashboard loads real data with no harness filter/table")
        snap("01-dashboard")

        # Dashboard workflow suggestion click opens Skill Finder with matching installable items.
        click_key_prefix(client, coach_window, "wf-")
        wait_page(
            client,
            coach_window,
            ["Skill Finder"],
            "skill finder from dashboard suggestion",
        )
        suggestion_elements = wait_tree(
            client,
            coach_window,
            lambda els: any(
                isinstance(el.get("key"), str) and el["key"].startswith("catalog-install-")
                for el in els
            )
            or any(
                "failed" in t.lower() or "error" in t.lower()
                for t in texts(els)
            ),
            "catalog matches from dashboard suggestion",
            timeout=90,
        )
        if not any(
            isinstance(el.get("key"), str) and el["key"].startswith("catalog-install-")
            for el in suggestion_elements
        ):
            raise QaError(
                f"Dashboard suggestion did not load installable catalog matches: {texts(suggestion_elements)[-20:]}"
            )
        checks.append("dashboard workflow suggestion opens Skill Finder with install matches")
        snap("01b-skill-finder-from-dashboard")

        # All main pages
        nav("timeline")
        wait_page(client, coach_window, ["Sessions, families, turns and agent time"], "timeline")
        checks.append("timeline renders without harness column")
        snap("02-timeline")

        nav("moments")
        wait_page(
            client,
            coach_window,
            ["Image moments from your sessions", "No coding moments", "Quality Flags", "Stories"],
            "coding moments",
        )
        checks.append("coding moments renders")
        snap("03-moments")

        nav("output")
        wait_page(client, coach_window, ["AI-Generated LoC"], "output")
        checks.append("output renders without harness breakdown")
        snap("04-output")
        click_key(client, coach_window, "tab-tokens")
        wait_page(
            client,
            coach_window,
            ["Approximation only", "Total Tokens", "By Model"],
            "output token usage",
        )
        token_elements = get_tree(client, coach_window)[1]
        if not contains_any(texts(token_elements), ["Top Requests by Token Usage"]):
            raise QaError("Token Usage top requests table is missing")
        if not any(
            isinstance(el.get("key"), str) and el["key"] == "chart"
            for el in token_elements
        ):
            raise QaError("Token Usage chart is missing")
        checks.append("output Token Usage tab renders totals, chart, models, and top requests")
        snap("04b-output-tokens")
        click_key(client, coach_window, "tab-burndown")
        wait_page(
            client,
            coach_window,
            ["Monthly Budget", "Monthly Token Burndown", "Safe Daily"],
            "output burndown",
        )
        burndown_elements = get_tree(client, coach_window)[1]
        if "burndown-budget-field" not in keys(burndown_elements):
            raise QaError("Burndown budget field is missing")
        checks.append("output Burndown tab renders chart, budget input, and projection")
        snap("04c-output-burndown")
        click_key(client, coach_window, "tab-code")
        wait_page(client, coach_window, ["AI-Generated LoC"], "output code tab return")

        nav("patterns")
        wait_page(
            client,
            coach_window,
            ["Work Hours", "Work hours, calendar and projects"],
            "patterns",
        )
        checks.append("patterns renders")
        snap("05-patterns")

        nav("curiosity")
        wait_page(
            client,
            coach_window,
            ["Sessions with inquiry", "Inquiry turns", "No curiosity data available"],
            "curiosity",
        )
        checks.append("curiosity renders")
        snap("06-curiosity")

        nav("anti-patterns")
        wait_page(
            client,
            coach_window,
            ["Total occurrences", "No anti-pattern findings", "Practice Group Scores"],
            "anti-patterns",
        )
        checks.append("anti-patterns renders")
        snap("07-anti-patterns")

        # Rules: list, open a rule, test it (read-only), verify result.
        nav("rules")
        wait_page(client, coach_window, ["Available Rules"], "rules")
        click_key(client, coach_window, "row-lazy-prompting")
        wait_tree(
            client,
            coach_window,
            lambda els: "rule-test-button" in keys(els),
            "rule detail view",
        )
        click_key(client, coach_window, "rule-test-button")
        wait_tree(
            client,
            coach_window,
            lambda els: contains_any(
                texts(els), ["Flagged", "CLEAN", "TRIGGERED", "No occurrences"]
            ),
            "rule test result",
            timeout=30,
        )
        detail_elements = get_tree(client, coach_window)[1]
        assert_no_harness(detail_elements, "rules detail")
        assert_no_copilot(detail_elements, "rules detail")
        checks.append("rules list, detail view, and live Test Rule work")
        if "threshold-minChars" not in keys(detail_elements):
            raise QaError("Rule threshold sliders did not render")
        click_key(client, coach_window, "rule-explain-button")
        wait_tree(
            client,
            coach_window,
            lambda els: any("Explanation" in t for t in texts(els)),
            "rule explanation",
            timeout=90,
        )
        checks.append("rule explanation flow renders")
        nav("rules")
        wait_tree(
            client,
            coach_window,
            lambda els: contains_any(texts(els), ["Rule Coverage Heatmap", "Available Rules"]),
            "rules coverage view",
            timeout=30,
        )
        rules_elements = get_tree(client, coach_window)[1]
        if not contains_any(texts(rules_elements), ["Local Rules & Trust"]):
            raise QaError("Local Rules & Trust section is missing")
        if not contains_any(texts(rules_elements), ["Rule Coverage Heatmap"]):
            raise QaError("Rule Coverage Heatmap is missing")
        checks.append("rule threshold sliders, trust panel, and coverage heatmap render")
        snap("08-rules-test-result")

        nav("playground")
        wait_page(client, coach_window, ["Prototype detection expressions against your filtered local data"], "rule playground")
        click_key(client, coach_window, "ref-fields-trigger")
        elements = wait_tree(
            client,
            coach_window,
            lambda els: any("Fields (" in t for t in texts(els)),
            "playground fields reference",
        )
        field_texts = texts(elements)
        if "harness" in {t.strip() for t in field_texts}:
            raise QaError("Rule Playground field reference still lists harness")
        if any("Harness" in t for t in field_texts):
            raise QaError("Rule Playground contains harness label")
        checks.append("rule playground hides harness from field reference")
        snap("09-playground-fields")

        nav("explorer")
        elements = wait_page(
            client,
            coach_window,
            ["Request Fields", "fields"],
            "data explorer",
        )
        if "harness" in {t.strip() for t in texts(elements)}:
            raise QaError("Data Explorer still lists harness field")
        if any("Harness" in t for t in texts(elements)):
            raise QaError("Data Explorer contains harness label")
        # Selecting a row must not let capped tables overflow into Distribution/other sections.
        click_key(client, coach_window, "row-requestId-0")
        elements = wait_tree(
            client,
            coach_window,
            lambda els: any("Open in Playground" in t for t in texts(els)),
            "data explorer selection detail",
        )
        assert_no_harness(elements, "data explorer selected field")
        clipped_tables: list[tuple[float, dict]] = []
        for table in [el for el in elements if el.get("role") == "table"]:
            ancestors = [
                el
                for el in elements
                if el.get("clips")
                and table.get("path", "").startswith(f"{el.get('path')}/")
            ]
            if ancestors:
                nearest = max(ancestors, key=lambda el: len(el.get("path", "")))
                clipped_tables.append((nearest["rect"][1] + nearest["rect"][3], nearest))
        if len(clipped_tables) < 2:
            raise QaError("Data Explorer field tables are not clipped/scrollable")
        distribution = next(
            (el for el in elements if el.get("text") == "Distribution"), None
        )
        if distribution is None:
            raise QaError("Data Explorer Distribution heading not found")
        visible_tables_bottom = max(
            el["rect"][1] + el["rect"][3]
            for el in elements
            if el.get("clips") and el.get("role") == "group" and el["rect"][3] <= 320
        )
        if distribution["rect"][1] < visible_tables_bottom:
            raise QaError(
                "Data Explorer overflow: Distribution heading overlaps clipped field tables"
            )
        scroll_key_into_view(client, coach_window, "explorer-open-playground")
        elements = wait_tree(
            client,
            coach_window,
            lambda els: any(
                el.get("text") == "Distribution"
                and el["rect"][1] < viewport_height - 80
                for el in els
            ),
            "scrolled Distribution heading",
        )
        checks.append("data explorer hides harness field and selection has no overlap")
        snap("10-data-explorer")
        snap("10-data-explorer-selected")

        nav("skills")
        wait_page(
            client,
            coach_window,
            ["Discover repeated, workflow-like prompts", "No repeated patterns found"],
            "skill finder",
        )
        click_key(client, coach_window, "skills-discover-button")
        catalog_elements = wait_tree(
            client,
            coach_window,
            lambda els: any(
                isinstance(el.get("key"), str) and el["key"].startswith("catalog-install-")
                for el in els
            )
            or contains_any(
                texts(els),
                ["No matching catalog items found", "Failed to fetch", "fetch failed", "Catalog feed"],
            ),
            "community catalog results",
            timeout=90,
        )
        install_keys = [
            el["key"]
            for el in catalog_elements
            if isinstance(el.get("key"), str) and el["key"].startswith("catalog-install-")
        ]
        if not install_keys:
            catalog_texts = texts(catalog_elements)
            if contains_any(catalog_texts, ["Failed to fetch", "fetch failed", "Catalog feed"]):
                raise QaError(f"Community catalog fetch failed: {catalog_texts[-20:]}")
        checks.append(
            "community catalog returns installable matches"
            if install_keys
            else "community catalog returned empty result"
        )
        snap("11-skill-finder")

        # Context Health tabs
        nav("context-health")
        wait_page(client, coach_window, ["Context Quality"], "context health", timeout=60)
        assert_no_harness(get_tree(client, coach_window)[1], "context quality")
        click_key(client, coach_window, "context-review-button")
        review_elements = wait_tree(
            client,
            coach_window,
            lambda els: any(
                isinstance(el.get("key"), str) and el["key"].startswith("review-")
                for el in els
            )
            or (args.allow_llm_errors and "context-review-error" in keys(els)),
            "context review result",
            timeout=120,
        )
        if any(isinstance(el.get("key"), str) and el["key"].startswith("review-") for el in review_elements):
            checks.append("context review returns workspace grades and findings")
        else:
            checks.append("context review surfaces model error state cleanly")
        checks.append("context health quality tab renders with no harness section")
        snap("12-context-quality")

        for tab_key, markers, label in [
            ("tab-management", ["Context Score", "Context management data is not reported"], "management"),
            ("tab-cache", ["Why the Cache Broke", "Prompt cache data is not reported"], "cache"),
            ("tab-token-types", ["Not reported", "Token types are not reported"], "token-types"),
            ("tab-quality", ["Context Quality", "Context quality data is not reported"], "quality"),
        ]:
            click_key(client, coach_window, tab_key)
            wait_page(client, coach_window, markers, f"context health {label}")
            assert_no_harness(get_tree(client, coach_window)[1], f"context health {label}")
            snap(f"13-context-{label}")
        # Session drilldown from management tab
        click_key(client, coach_window, "tab-management")
        wait_page(client, coach_window, ["Context Score", "Context management data is not reported"], "context health management")
        management_elements = get_tree(client, coach_window)[1]
        row_keys = [
            el["key"]
            for el in management_elements
            if isinstance(el.get("key"), str) and el["key"].startswith("row-") and el["key"] != "table-header"
        ]
        if not row_keys:
            raise QaError("No context management workspace row available for session drilldown")
        click_key(client, coach_window, row_keys[0])
        drilldown_elements = wait_tree(
            client,
            coach_window,
            lambda els: contains_any(texts(els), ["Session Drilldown"])
            and any("ses_" in t for t in texts(els)),
            "context session drilldown",
            timeout=30,
        )
        if contains_any(texts(drilldown_elements), ["getWorkspaceContextSessions", "No session context details"]):
            raise QaError(f"Context session drilldown failed: {texts(drilldown_elements)[-20:]}")
        checks.append("context health workspace session drilldown loads real sessions")
        checks.append("context health tabs render with no harness tables/labels")

        # Level Up tabs
        nav("level-up")
        wait_page(client, coach_window, ["Grow your agentic engineering practice"], "level up")
        learning_elements = get_tree(client, coach_window)[1]
        if "levelup-quiz-button" not in keys(learning_elements):
            raise QaError("Generate quiz button is missing (LLM features unavailable?)")
        click_key(client, coach_window, "levelup-quiz-button")
        quiz_elements = wait_tree(
            client,
            coach_window,
            lambda els: any(el.get("key") == "quiz-0" for el in els),
            "learning quiz",
            timeout=120,
        )
        if not any(el.get("key") == "quiz-0" for el in quiz_elements):
            raise QaError(f"Learning quiz did not render questions: {texts(quiz_elements)[-20:]}")
        click_key(client, coach_window, "levelup-resources-button")
        resource_elements = wait_tree(
            client,
            coach_window,
            lambda els: any(el.get("key") == "resource-0" for el in els),
            "learning resources",
            timeout=120,
        )
        resource_card = next((el for el in resource_elements if el.get("key") == "resource-0"), None)
        if resource_card is None:
            raise QaError(f"Learning resources did not render: {texts(resource_elements)[-20:]}")
        if resource_card.get("role") != "link":
            raise QaError(f"Learning resource card is not a link: {resource_card}")
        checks.append("learning quiz and resource generation return clickable resource cards")
        for tab_key, markers, label in [
            ("tab-achievements", ["XP", "unlocked"], "achievements"),
            ("tab-sdlc", ["Agentic SDLC Score", "Work Type Distribution", "MCP Servers"], "sdlc"),
            ("tab-share", ["Agentic Engineering Stats", "Copy summary", "Download PNG card"], "share"),
            ("tab-learning", ["Focus Tips", "Learning Center", "Generate quiz"], "learning"),
        ]:
            click_key(client, coach_window, tab_key)
            wait_page(client, coach_window, markers, f"level up {label}")
            assert_no_harness(get_tree(client, coach_window)[1], f"level up {label}")
            if label == "sdlc":
                sdlc_elements = get_tree(client, coach_window)[1]
                if not contains_any(texts(sdlc_elements), ["Repository Scan"]):
                    raise QaError("SDLC repository scan section is missing")
                checks.append("SDLC MCP and repository scan sections render")
            if label == "share":
                click_key(client, coach_window, "share-download-button")
                share_elements = wait_tree(
                    client,
                    coach_window,
                    lambda els: contains_any(texts(els), ["PNG card saved to", "Export failed", "failed"]),
                    "share PNG export",
                    timeout=30,
                )
                share_texts = texts(share_elements)
                saved = next((t for t in share_texts if "PNG card saved to" in t), None)
                if not saved:
                    raise QaError(f"Share PNG export failed: {share_texts[-20:]}")
                exported_path = saved.split("PNG card saved to ", 1)[1].strip()
                if not os.path.exists(exported_path):
                    raise QaError(f"Share PNG path does not exist: {exported_path}")
                with open(exported_path, "rb") as handle:
                    png = handle.read()
                if png[:8] != b"\x89PNG\r\n\x1a\n" or len(png) < 1000:
                    raise QaError(f"Share export is not a valid PNG: {exported_path}")
                checks.append("share PNG card exports a valid PNG file")
            snap(f"14-level-{label}")
        checks.append("level up tabs render with no harness labels")

        # Sync responsive
        nav("dashboard")
        wait_page(client, coach_window, ["Practice Scores"], "dashboard return")
        click_key(client, coach_window, "sync-button")
        wait_tree(
            client,
            coach_window,
            lambda els: "sync-button" in keys(els) and not any(
                e.get("key") == "sync-button" and e.get("disabled") for e in els
            ),
            "sync completion",
            timeout=30,
        )
        wait_page(client, coach_window, ["Practice Scores"], "dashboard after sync")
        checks.append("Sync completes and dashboard remains rendered")

        report["ok"] = True
        report["checks"] = checks
        report["snapshots"] = snapshots
        report["finishedAt"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        (out_dir / "report.json").write_text(json.dumps(report, indent=2) + "\n")
        print(f"PASS {len(checks)} checks")
        for item in checks:
            print(f"  ✓ {item}")
        if snapshots:
            print(f"Snapshots: {out_dir}")
        return 0
    except Exception as error:  # noqa: BLE001 - report every failure
        report["ok"] = False
        report["error"] = str(error)
        report["checks"] = checks
        report["snapshots"] = snapshots
        report["finishedAt"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        (out_dir / "report.json").write_text(json.dumps(report, indent=2) + "\n")
        print(f"FAIL: {error}", file=sys.stderr)
        print(f"Report: {out_dir / 'report.json'}", file=sys.stderr)
        return 1
    finally:
        if client is not None:
            try:
                client.call("quit", timeout=2)
            except Exception:
                pass
            try:
                client.close()
            except Exception:
                pass
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            try:
                os.killpg(proc.pid, signal.SIGTERM)
            except ProcessLookupError:
                pass
            try:
                proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                try:
                    os.killpg(proc.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
        log_file.close()
        if not args.keep_home:
            shutil.rmtree(home, ignore_errors=True)
        try:
            sock.unlink()
        except FileNotFoundError:
            pass


if __name__ == "__main__":
    raise SystemExit(main())
