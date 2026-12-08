#!/usr/bin/env python3
"""Build the static NeurIPS 2026 paper catalog from metadata only."""

import argparse
from collections import Counter, defaultdict
from datetime import datetime
import json
import os
from pathlib import Path
import re
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent
GROUP = "NeurIPS.cc/2026/Conference"
GROUP_URL = f"https://openreview.net/group?id={GROUP}"
API = "https://api2.openreview.net"
PROGRAM = "https://neurips.cc/static/virtual/data/neurips-2026-orals-posters.json"
MIRROR = (
    "https://huggingface.co/datasets/ai-conferences/NeurIPS2026/"
    "resolve/a8c99e29cf57820539485e02b6e2f91127d616ed/data/train-00000-of-00001.parquet"
)
TIERS = ("oral", "spotlight", "poster")
FORUM_ID = re.compile(r"[A-Za-z0-9_-]{10}")
ARXIV_ID = re.compile(r"[0-9]{4}\.[0-9]{4,5}(?:v[0-9]+)?")
AREAS = {
    "AI_network_science": "AI 与网络科学",
    "LLMs": "大语言模型",
    "RL": "强化学习",
    "ai_4_creatives": "AI 与创意",
    "ai_4_health": "AI 与健康",
    "ai_4_physical_sciences": "AI 与物理科学",
    "ai_4_social_sciences": "AI 与社会科学",
    "ai_4_sustainability": "AI 与可持续发展",
    "computer_vision": "计算机视觉",
    "data_centric_ai": "数据中心 AI",
    "deep_learning": "深度学习",
    "general_ml": "通用机器学习",
    "generalization": "泛化",
    "human_interaction": "人机交互",
    "neuroscience": "神经科学",
    "optimization": "优化",
    "other": "其他",
    "probabilistic_methods": "概率方法",
    "robotics": "机器人",
    "sociotechnical_ai": "社会技术 AI",
    "sysml_infrastructure": "机器学习系统",
    "theory": "理论",
}


def fetch(url, token=None):
    headers = {"User-Agent": "NeurIPS2026-metadata-catalog/1.0"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    with urlopen(Request(url, headers=headers), timeout=180) as response:
        return response.read()


def get_id(url):
    parsed = urlsplit(url or "")
    if parsed.hostname != "openreview.net" or parsed.path != "/forum":
        return ""
    identifier = parse_qs(parsed.query).get("id", [""])[0]
    return identifier if FORUM_ID.fullmatch(identifier) else ""


def read_mirror(path):
    import io
    from pyarrow import parquet

    return parquet.read_table(path if path else io.BytesIO(fetch(MIRROR))).to_pylist()


def get_openreview():
    token = os.environ.get("NEURIPS_OPENREVIEW_TOKEN")
    groups = json.loads(fetch(f"{API}/groups?{urlencode({'id': GROUP})}", token))
    content = groups["groups"][0]["content"]
    invitation = content["submission_id"]["value"]
    decision_map = content["decision_heading_map"]["value"]
    rows = []
    for venue, decision in decision_map.items():
        match = re.fullmatch(r"Accept \((oral|spotlight|poster)\)", decision)
        if not match:
            continue
        tier = match[1]
        offset = 0
        seen = set()
        while True:
            query = urlencode({
                "invitation": invitation, "content.venue": venue,
                "limit": 500, "offset": offset, "count": "true",
                "sort": "number:asc",
            })
            page = json.loads(fetch(f"{API}/notes?{query}", token))
            for note in page["notes"]:
                identifier = note["forum"]
                if identifier in seen:
                    raise ValueError(f"Repeated OpenReview result while paging {tier}: {identifier}")
                seen.add(identifier)
                values = {key: field.get("value") for key, field in note["content"].items()}
                rows.append({
                    "paper_id": identifier,
                    "paper_url": f"https://openreview.net/forum?id={identifier}",
                    "title": values.get("title"),
                    "authors": values.get("authors"),
                    "type": tier,
                    "primary_area": values.get("primary_area"),
                    "abstract": values.get("abstract"),
                    "keywords": values.get("keywords"),
                    "submission_number": note.get("number"),
                })
            offset += len(page["notes"])
            if not page["notes"] or (page.get("count") is not None and offset >= page["count"]):
                break
        if not seen:
            raise ValueError(f"No OpenReview results for {tier}")
    return rows


def clean_link(url):
    if not url:
        return ""
    parsed = urlsplit(url.strip())
    return parsed.geturl() if parsed.scheme in ("https", "http") and parsed.hostname and not parsed.username else ""


def read_schedule(program):
    events = [event for event in program["results"] if event["sourceurl"] == GROUP_URL]
    ids_by_uid = {}
    for event in events:
        identifier = get_id(event["paper_url"])
        if identifier:
            ids_by_uid[event["uid"]] = identifier

    schedule = defaultdict(list)
    for event in events:
        identifier = get_id(event["paper_url"]) or ids_by_uid.get(event["uid"])
        if identifier:
            schedule[identifier].append(event)
    return schedule


def paper_record(row, events):
    paper_id = row["paper_id"]
    if not FORUM_ID.fullmatch(paper_id) or get_id(row["paper_url"]) != paper_id:
        raise ValueError(f"Invalid OpenReview link for {paper_id}")
    tier = row["type"].lower()
    if tier not in TIERS:
        raise ValueError(f"Unexpected acceptance type for {paper_id}: {tier}")

    schedules = []
    project = github = official_arxiv = ""
    for event in sorted(events, key=lambda event: event["eventtype"] != "Poster"):
        session = event.get("session") or ""
        if session.startswith("Orals "):
            site = "Sydney"
        else:
            city = session.split(" ", 1)[0]
            site = city if city in {"Sydney", "Atlanta", "Paris"} else ""
        path = event["virtualsite_url"]
        if re.fullmatch(r"/virtual/2026/(?:poster|oral)/[0-9]+", path or ""):
            schedules.append({
                "site": site,
                "session": session,
                "room": event.get("room_name") or "",
                "position": event.get("poster_position") or "",
                "url": f"https://neurips.cc{path}",
            })
        link = clean_link(event.get("url"))
        parsed = urlsplit(link)
        if parsed.hostname in {"github.com", "www.github.com"}:
            github = github or link
        elif parsed.hostname in {"arxiv.org", "www.arxiv.org"}:
            arxiv_id = parsed.path.removeprefix("/abs/").removeprefix("/pdf/").removesuffix(".pdf")
            if ARXIV_ID.fullmatch(arxiv_id):
                official_arxiv = official_arxiv or arxiv_id
        elif link and parsed.hostname != "openreview.net":
            project = project or link

    arxiv_id = official_arxiv or row.get("arxiv_id") or ""
    arxiv_source = "official" if official_arxiv else (row.get("arxiv_id_source") or "")
    if arxiv_id and not ARXIV_ID.fullmatch(arxiv_id):
        raise ValueError(f"Invalid arXiv identifier for {paper_id}: {arxiv_id}")
    title = (row["title"] or "").strip()
    if not title:
        raise ValueError(f"Missing title for {paper_id}")
    area = row.get("primary_area") or ""
    return {
        "id": paper_id,
        "title": title,
        "authors": row.get("authors") or [],
        "type": tier,
        "area": AREAS.get(area, area.replace("_", " ") or "未标注"),
        "abstract": (row.get("abstract") or "").strip(),
        "keywords": row.get("keywords") or [],
        "number": row.get("submission_number"),
        "arxiv": arxiv_id,
        "arxivSource": arxiv_source,
        "github": github,
        "project": project,
        "schedule": schedules,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", choices=("mirror", "openreview"), default="mirror")
    parser.add_argument("--mirror-file", type=Path, help="Use a downloaded metadata Parquet file.")
    parser.add_argument("--program-file", type=Path, help="Use a downloaded official schedule JSON file.")
    parser.add_argument("--date", default=datetime.now(ZoneInfo("Asia/Hong_Kong")).date().isoformat())
    parser.add_argument("--output", type=Path, default=ROOT / "data.js")
    args = parser.parse_args()
    rows = get_openreview() if args.source == "openreview" else read_mirror(args.mirror_file)
    program = json.loads(args.program_file.read_bytes() if args.program_file else fetch(PROGRAM))
    schedule = read_schedule(program)
    papers = [paper_record(row, schedule[row["paper_id"]]) for row in rows]
    if len({paper["id"] for paper in papers}) != len(papers):
        raise ValueError("Duplicate OpenReview forum IDs in the input")
    counts = Counter(paper["type"] for paper in papers)
    if any(not counts[tier] for tier in TIERS):
        raise ValueError(f"Missing acceptance type: {counts}")
    papers.sort(key=lambda paper: (TIERS.index(paper["type"]), paper["number"] or 0, paper["id"]))
    metadata = {"date": args.date, "source": args.source}
    temp = args.output.with_suffix(".tmp")
    with temp.open("w", encoding="utf-8") as output:
        output.write("window.NEURIPS_DATA = " + json.dumps(metadata, ensure_ascii=False)[:-1] + ', "papers": [\n')
        for index, paper in enumerate(papers):
            if index:
                output.write(",\n")
            output.write(json.dumps(paper, ensure_ascii=False, separators=(",", ":")))
        output.write("\n]};\n")
    temp.replace(args.output)
    print(f"{len(papers)} papers", {tier: counts[tier] for tier in TIERS})
    print("With an official conference entry:", sum(bool(paper["schedule"]) for paper in papers))


if __name__ == "__main__":
    main()
