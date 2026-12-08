"use strict";

const $ = (id) => document.getElementById(id);
const dataset = window.NEURIPS_DATA;
const tierNames = { oral: "Oral", spotlight: "Spotlight", poster: "Poster" };
const tierOrder = Object.keys(tierNames);
const areaStyle = {
  "AI 与网络科学": ["AI & Network Science", "#0d9488"],
  "AI 与健康": ["AI for Health", "#e11d48"],
  "AI 与创意": ["AI for Creatives", "#db2777"],
  "AI 与物理科学": ["AI for Physical Sciences", "#a16207"],
  "AI 与社会科学": ["AI for Social Sciences", "#c026d3"],
  "AI 与可持续发展": ["AI for Sustainability", "#65a30d"],
  "计算机视觉": ["Computer Vision", "#db2777"],
  "数据中心 AI": ["Data-Centric AI", "#ca8a04"],
  "深度学习": ["Deep Learning", "#7c3aed"],
  "通用机器学习": ["General Machine Learning", "#2563eb"],
  "泛化": ["Generalization", "#b45309"],
  "人机交互": ["Human Interaction", "#0284c7"],
  "大语言模型": ["Large Language Models", "#6366f1"],
  "神经科学": ["Neuroscience", "#65a30d"],
  "优化": ["Optimization", "#059669"],
  "概率方法": ["Probabilistic Methods", "#9333ea"],
  "强化学习": ["Reinforcement Learning", "#f97316"],
  "机器人": ["Robotics", "#0891b2"],
  "社会技术 AI": ["Sociotechnical AI", "#c026d3"],
  "机器学习系统": ["ML Systems", "#475569"],
  "理论": ["Theory", "#8b5cf6"],
  "其他": ["Other", "#6b7280"],
};
const areaColor = (area) => areaStyle[area]?.[1] ?? "#6b7280";
const icons = {
  external: '<svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3h7v7M10 14L21 3M21 14v7H3V3h7" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>',
  pdf: '<svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2h9l5 5v15H6z M14 2v6h6" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round"/></svg>',
  web: '<svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2" fill="none"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18" stroke="currentColor" stroke-width="1.6" fill="none"/></svg>',
};
const pageSize = 24;
const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
const count = new Intl.NumberFormat("zh-CN");
const fields = ["query", "scope", "site", "session", "resource", "sort", "saved"];
const defaults = {
  query: "", scope: "all", tier: "", areas: [], site: "", session: "",
  resource: "", sort: "default", saved: false, view: "cards", page: 1,
};
const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character]);
const normalize = (value) => value.normalize("NFKC").toLowerCase();
const validOptions = (id) => Array.from($(id).options, (option) => option.value);
const option = (value, label) => new Option(label, value);
const forum = (paper) => `https://openreview.net/forum?id=${encodeURIComponent(paper.id)}`;
const pdf = (paper) => `https://openreview.net/pdf?id=${encodeURIComponent(paper.id)}`;
const arxiv = (paper) => paper.arxiv ? `https://arxiv.org/abs/${paper.arxiv}` : "";
const outputLink = (url, label, icon = "") => url
  ? `<a${icon ? ' class="link-btn"' : ""} href="${escape(url)}" target="_blank" rel="noopener noreferrer">${icon}${escape(label)}</a>`
  : "";

function readStorage(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(`neurips26-${key}`) ?? "null") ?? fallback;
  } catch {
    return fallback;
  }
}

function storeValue(key, value) {
  try {
    localStorage.setItem(`neurips26-${key}`, JSON.stringify(value));
  } catch {
    // The page remains usable when the browser disables local storage.
  }
}

function start() {
  if (!dataset?.papers?.length) {
    $("result-count").textContent = "论文目录加载失败";
    $("results").innerHTML = '<p class="empty">请确认 data.js 与 index.html 位于同一目录。</p>';
    return;
  }

  const papers = dataset.papers.map((paper) => {
    const search = {
      title: normalize(paper.title),
      authors: normalize(paper.authors.join(" ")),
      abstract: normalize(paper.abstract),
    };
    search.all = [
      ...Object.values(search),
      normalize([paper.id, paper.number, paper.arxiv, paper.area, ...paper.keywords].join(" ")),
    ].join("\n");
    return { ...paper, search };
  });
  const paperById = new Map(papers.map((paper) => [paper.id, paper]));
  const areaCounts = new Map();
  const tierCounts = { oral: 0, spotlight: 0, poster: 0 };
  const siteNames = new Set();
  const sessionsBySite = new Map();
  for (const paper of papers) {
    tierCounts[paper.type]++;
    areaCounts.set(paper.area, (areaCounts.get(paper.area) ?? 0) + 1);
    for (const schedule of paper.schedule) {
      if (schedule.site) siteNames.add(schedule.site);
      if (schedule.session) sessionsBySite.set(schedule.session, schedule.site);
    }
  }
  const areaNames = [...areaCounts.keys()].sort((left, right) =>
    areaCounts.get(right) - areaCounts.get(left) || collator.compare(left, right));
  const storedFavorites = readStorage("favorites", []);
  const favorites = new Set(Array.isArray(storedFavorites) ? storedFavorites.filter((id) => paperById.has(id)) : []);
  let state;
  let results = [];
  let expandAbstracts = false;
  let noticeTimer;
  let queryTimer;

  const arxivCount = papers.filter((paper) => paper.arxiv).length;
  const githubCount = papers.filter((paper) => paper.github).length;
  $("global-stats").textContent = `${count.format(papers.length)} 篇录用论文 · ${count.format(arxivCount)} 篇有 arXiv · ${count.format(githubCount)} 篇有 GitHub`;
  for (const city of [...siteNames].sort(collator.compare)) $("site").add(option(city, city));
  const largestArea = areaCounts.get(areaNames[0]);
  $("areas").innerHTML = areaNames.map((area) => {
    const size = areaCounts.get(area);
    const english = areaStyle[area]?.[0];
    return `<button type="button" class="cat-item" data-area="${escape(area)}" style="--c:${areaColor(area)}">
      <span class="bar" style="width:${100 * size / largestArea}%"></span><span class="dot" aria-hidden="true"></span>
      <span class="label">${escape(area)}${english ? `<small lang="en">${escape(english)}</small>` : ""}</span>
      <span class="count">${count.format(size)}</span></button>`;
  }).join("");
  $("tiers").innerHTML = [["", "全部", papers.length], ...tierOrder.map((tier) => [tier, tierNames[tier], tierCounts[tier]])]
    .map(([id, label, size]) => `<button type="button" class="check tier-option" data-tier="${id}">${label}<span class="count">${count.format(size)}</span></button>`).join("");
  $("data-info").innerHTML = [
    `数据快照 ${escape(dataset.date)}`,
    outputLink("https://neurips.cc/virtual/2026/papers.html", "NeurIPS 官方日程"),
    dataset.source === "mirror"
      ? outputLink("https://huggingface.co/datasets/ai-conferences/NeurIPS2026", "OpenReview 元数据镜像")
      : outputLink("https://openreview.net/group?id=NeurIPS.cc/2026/Conference", "OpenReview 元数据"),
  ].join(" · ");
  if (dataset.source === "mirror" && papers.length !== 7899) {
    $("data-info").insertAdjacentHTML("beforeend", `<div>元数据快照收录 ${count.format(papers.length)} 篇
      · ${outputLink("https://blog.neurips.cc/2026/12/04/reflections-on-the-neurips-2026-main-track-review-process/", "大会总结公布 7,899 篇")}</div>`);
  }

  function updateSessionOptions(city) {
    const choices = [...sessionsBySite.keys()].filter((name) => !city || sessionsBySite.get(name) === city);
    $("session").replaceChildren(option("", "全部场次"), ...choices.sort(collator.compare).map((name) => option(name, name)));
  }

  function loadHash() {
    const hash = new URLSearchParams(location.hash.slice(1));
    const select = (name) => validOptions(name).includes(hash.get(name)) ? hash.get(name) : defaults[name];
    const site = select("site");
    updateSessionOptions(site);
    state = {
      ...defaults,
      query: hash.get("query") ?? "",
      scope: select("scope"),
      site,
      session: select("session"),
      resource: select("resource"),
      sort: select("sort"),
      tier: tierOrder.includes(hash.get("tier")) ? hash.get("tier") : "",
      areas: hash.getAll("area").filter((area) => areaCounts.has(area)),
      saved: hash.get("saved") === "1",
      view: ["cards", "list", "table"].includes(hash.get("view")) ? hash.get("view") : "cards",
      page: Math.max(1, Number.parseInt(hash.get("page"), 10) || 1),
    };
    syncInputs();
    render();
  }

  function writeHash() {
    const hash = new URLSearchParams();
    for (const key of ["query", "scope", "site", "session", "resource", "sort", "tier", "view", "page"]) {
      if (state[key] !== defaults[key]) hash.set(key, state[key]);
    }
    for (const area of state.areas) hash.append("area", area);
    if (state.saved) hash.set("saved", "1");
    const fragment = hash.toString();
    if (location.hash.slice(1) === fragment) return;
    if (location.protocol === "file:") {
      location.hash = fragment;
      return;
    }
    const url = fragment ? `#${fragment}` : location.href.split("#")[0];
    history.replaceState(null, "", url);
  }

  function syncInputs() {
    for (const id of fields) {
      if (id === "saved") $(id).checked = state.saved;
      else $(id).value = state[id];
    }
  }

  function filteredPapers() {
    const terms = [...normalize(state.query).matchAll(/"([^"]+)"|[^\s"]+/g)].map((match) => match[1] ?? match[0]);
    const chosenAreas = new Set(state.areas);
    const filtered = papers.filter((paper) => {
      if (state.tier && state.tier !== paper.type) return false;
      if (chosenAreas.size && !chosenAreas.has(paper.area)) return false;
      if (state.saved && !favorites.has(paper.id)) return false;
      if (state.resource && !paper[state.resource]) return false;
      if ((state.site || state.session) && !paper.schedule.some((schedule) =>
        (!state.site || schedule.site === state.site) && (!state.session || schedule.session === state.session))) return false;
      return terms.every((term) => paper.search[state.scope].includes(term));
    });
    if (state.sort === "title") filtered.sort((left, right) => collator.compare(left.title, right.title));
    if (state.sort === "number") filtered.sort((left, right) => (left.number || Infinity) - (right.number || Infinity));
    if (state.sort === "relevance" && terms.length) {
      const weights = filtered.map((paper) => {
        const score = terms.reduce((sum, term) => sum + 5 * paper.search.title.includes(term)
          + 2 * paper.search.authors.includes(term) + Number(paper.search.abstract.includes(term)), 0);
        return { paper, score };
      });
      return weights.sort((left, right) => right.score - left.score).map(({ paper }) => paper);
    }
    return filtered;
  }

  function resourceLinks(paper) {
    const badge = !paper.arxiv ? '<span class="badge none">未找到 arXiv</span>'
      : paper.arxivSource === "title_judge" ? '<span class="badge warn">arXiv 待核对</span>'
      : paper.arxivSource === "title_snapshot" ? '<span class="badge warn">arXiv 标题匹配</span>'
      : '<span class="badge ok">有 arXiv</span>';
    return `<div class="links">
      ${outputLink(forum(paper), "OpenReview", icons.external)}${outputLink(pdf(paper), "PDF", icons.pdf)}
      ${outputLink(arxiv(paper), `arXiv ${paper.arxiv}`, icons.external)}
      ${outputLink(paper.github, "GitHub", icons.external)}${outputLink(paper.project, "项目主页", icons.web)}
      ${outputLink(paper.schedule[0]?.url, "大会页面", icons.web)}${badge}</div>`;
  }

  function scheduleText(paper) {
    return [...new Set(paper.schedule.map(({ session, room, position }) =>
      [session, room, position].filter(Boolean).join(" · ")))].filter(Boolean).join(" / ");
  }

  function paperMeta(paper) {
    const sessions = [...new Set(paper.schedule.map(({ session }) => session).filter(Boolean))];
    const locations = [...new Set(paper.schedule.map(({ room, position }) =>
      [room, position].filter(Boolean).join(" ")).filter(Boolean))];
    if (!sessions.length && !locations.length) return "";
    return `<div class="meta">
      ${sessions.length ? `<span><span aria-hidden="true">🗓</span> ${escape(sessions.join(" / "))}</span>` : ""}
      ${locations.length ? `<span><span aria-hidden="true">📍</span> ${escape(locations.join(" / "))}</span>` : ""}
    </div>`;
  }

  function tags(paper) {
    return `<div class="tags">
      <button type="button" class="chip primary" style="--c:${areaColor(paper.area)}" data-area="${escape(paper.area)}">${escape(paper.area)}</button>
      <button type="button" class="chip" style="--c:var(--accent)" data-tier="${paper.type}">${tierNames[paper.type]}</button>
    </div>`;
  }

  function authors(paper, limit = paper.authors.length) {
    return `<p class="authors">${escape(paper.authors.slice(0, limit).join(", "))}${paper.authors.length > limit ? " 等" : ""}</p>`;
  }

  function title(paper) {
    return `<a class="paper-title" href="${forum(paper)}" target="_blank" rel="noopener noreferrer">${escape(paper.title)}</a>`;
  }

  function favoriteButton(paper) {
    const saved = favorites.has(paper.id);
    return `<button type="button" class="fav${saved ? " on" : ""}" data-paper="${paper.id}" aria-pressed="${saved}"
      aria-label="${saved ? "取消收藏" : "收藏"} ${escape(paper.title)}">${saved ? "★" : "☆"}</button>`;
  }

  function abstract(paper) {
    if (!paper.abstract) return '<div class="no-abs">暂无摘要。</div>';
    return `<div class="abstract-wrapper">
      <p class="abstract${expandAbstracts ? "" : " clamp"}">${escape(paper.abstract)}</p>
      ${paper.keywords.length ? `<p class="authors" data-keywords${expandAbstracts ? "" : " hidden"}>关键词 · ${escape(paper.keywords.join("、"))}</p>` : ""}
      <button type="button" class="abs-toggle" aria-expanded="${expandAbstracts}">${expandAbstracts ? "收起摘要 ▴" : "展开摘要 ▾"}</button>
    </div>`;
  }

  function setAbstractExpanded(button, expanded) {
    const section = button.closest(".abstract-wrapper");
    section.querySelector(".abstract").classList.toggle("clamp", !expanded);
    const keywords = section.querySelector("[data-keywords]");
    if (keywords) keywords.hidden = !expanded;
    button.setAttribute("aria-expanded", expanded);
    button.textContent = expanded ? "收起摘要 ▴" : "展开摘要 ▾";
  }

  function card(paper) {
    return `<article class="card" style="--c:${areaColor(paper.area)}">
      <div class="card-head"><span class="pid">${paper.number ? `#${paper.number}` : ""}</span>
        <h3 class="card-title">${title(paper)}</h3>${favoriteButton(paper)}</div>
      ${authors(paper, 8)}${tags(paper)}${paperMeta(paper)}${resourceLinks(paper)}${abstract(paper)}
    </article>`;
  }

  function compactRow(paper) {
    const byline = `${paper.authors.slice(0, 5).join(", ")}${paper.authors.length > 5 ? " 等" : ""} · ${tierNames[paper.type]} · ${paper.area}`;
    return `<article class="row${expandAbstracts ? " open" : ""}" style="--c:${areaColor(paper.area)}">
      ${favoriteButton(paper)}<span class="pid">${paper.number ? `#${paper.number}` : ""}</span>
      <div class="row-main"><div class="row-title">${title(paper)}</div><div class="row-sub">${escape(byline)}</div></div>
      <div class="row-right">${outputLink(pdf(paper), "PDF", icons.pdf)}
        <button type="button" class="link-btn" data-row-detail aria-expanded="${expandAbstracts}">详情</button></div>
      <div class="row-detail"${expandAbstracts ? "" : " hidden"}>${tags(paper)}${paperMeta(paper)}${resourceLinks(paper)}${abstract(paper)}</div>
    </article>`;
  }

  function setRowExpanded(button, expanded) {
    const row = button.closest(".row");
    row.classList.toggle("open", expanded);
    row.querySelector(".row-detail").hidden = !expanded;
    button.setAttribute("aria-expanded", expanded);
  }

  function tableRow(paper) {
    return `<tr><td class="t-title">${title(paper)}${authors(paper, 4)}${abstract(paper)}</td>
      <td class="t-tags">${tags(paper)}</td><td>${escape(scheduleText(paper) || "—")}</td>
      <td>${resourceLinks(paper)}</td><td>${favoriteButton(paper)}</td></tr>`;
  }

  function renderActiveFilters() {
    const filters = [["query", state.query], ["tier", tierNames[state.tier]], ["site", state.site],
      ["session", state.session], ["resource", $("resource").selectedOptions[0]?.textContent, state.resource],
      ["saved", state.saved ? "只看收藏" : ""], ...state.areas.map((area) => ["area", area])];
    $("active-filters").innerHTML = filters.filter(([, label, visible = label]) => visible).map(([key, label]) =>
      `<button type="button" class="pill" data-clear="${key}" data-label="${escape(label)}" aria-label="清除筛选 ${escape(label)}">${escape(label)}<span aria-hidden="true">×</span></button>`).join("");
  }

  function render() {
    results = filteredPapers();
    const totalPages = Math.max(1, Math.ceil(results.length / pageSize));
    state.page = Math.min(state.page, totalPages);
    const visible = results.slice((state.page - 1) * pageSize, state.page * pageSize);
    $("result-count").textContent = `${count.format(results.length)} 篇论文`;
    $("saved-count").textContent = count.format(favorites.size);
    $("pages").hidden = totalPages === 1;
    $("page-info").textContent = `第 ${state.page} / ${totalPages} 页`;
    $("previous").disabled = state.page <= 1;
    $("next").disabled = state.page >= totalPages;
    for (const id of ["abstracts", "random", "csv"]) $(id).disabled = !visible.length;
    for (const button of $("tiers").querySelectorAll("button")) {
      button.setAttribute("aria-pressed", button.dataset.tier === state.tier);
    }
    for (const button of $("areas").querySelectorAll("button")) {
      const active = state.areas.includes(button.dataset.area);
      button.setAttribute("aria-pressed", active);
      button.classList.toggle("active", active);
    }
    for (const button of $("views").querySelectorAll("button")) {
      const active = button.dataset.view === state.view;
      button.setAttribute("aria-pressed", active);
      button.classList.toggle("active", active);
    }
    renderActiveFilters();
    $("results").className = `results${visible.length ? ` ${state.view === "list" ? "compact" : state.view}` : ""}`;
    if (!visible.length) {
      $("results").innerHTML = '<p class="empty">没有符合条件的论文。</p>';
    } else if (state.view === "table") {
      $("results").innerHTML = `<div class="table-wrap"><table>
        <thead><tr><th>论文与作者</th><th>分类</th><th>场次</th><th>资源</th><th>收藏</th></tr></thead>
        <tbody>${visible.map(tableRow).join("")}</tbody></table></div>`;
    } else {
      $("results").innerHTML = visible.map(state.view === "list" ? compactRow : card).join("");
    }
    writeHash();
  }

  function resetPage() {
    state.page = 1;
    render();
  }

  for (const id of fields) {
    $(id).addEventListener(id === "query" ? "input" : "change", () => {
      clearTimeout(queryTimer);
      queryTimer = undefined;
      state[id] = id === "saved" ? $(id).checked : $(id).value;
      if (id === "site") {
        state.session = "";
        updateSessionOptions(state.site);
      }
      if (id === "query") queryTimer = setTimeout(() => {
        queryTimer = undefined;
        resetPage();
      }, 120);
      else resetPage();
    });
  }
  function toggleArea(area) {
    state.areas = state.areas.includes(area) ? state.areas.filter((item) => item !== area) : [...state.areas, area];
    resetPage();
  }
  $("areas").addEventListener("click", (event) => {
    const button = event.target.closest("[data-area]");
    if (button) toggleArea(button.dataset.area);
  });
  $("tiers").addEventListener("click", (event) => {
    const button = event.target.closest("[data-tier]");
    if (!button) return;
    state.tier = button.dataset.tier;
    resetPage();
  });
  $("active-filters").addEventListener("click", (event) => {
    const button = event.target.closest("[data-clear]");
    if (!button) return;
    const key = button.dataset.clear;
    if (key === "area") state.areas = state.areas.filter((area) => area !== button.dataset.label);
    else state[key] = defaults[key];
    if (key === "site") {
      state.session = "";
      updateSessionOptions("");
    }
    syncInputs();
    resetPage();
  });
  $("views").addEventListener("click", (event) => {
    const button = event.target.closest("[data-view]");
    if (!button) return;
    state.view = button.dataset.view;
    render();
  });
  $("reset").addEventListener("click", () => {
    clearTimeout(queryTimer);
    queryTimer = undefined;
    state = { ...defaults, view: state.view };
    updateSessionOptions("");
    syncInputs();
    render();
  });
  $("results").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.hasAttribute("data-area")) {
      toggleArea(button.dataset.area);
      return;
    }
    if (button.hasAttribute("data-tier")) {
      state.tier = state.tier === button.dataset.tier ? "" : button.dataset.tier;
      resetPage();
      return;
    }
    if (button.classList.contains("abs-toggle")) {
      setAbstractExpanded(button, button.getAttribute("aria-expanded") !== "true");
      return;
    }
    if (button.hasAttribute("data-row-detail")) {
      setRowExpanded(button, button.getAttribute("aria-expanded") !== "true");
      return;
    }
    if (!button.hasAttribute("data-paper")) return;
    const id = button.dataset.paper;
    if (favorites.has(id)) favorites.delete(id);
    else favorites.add(id);
    storeValue("favorites", [...favorites]);
    if (state.saved) render();
    else {
      button.outerHTML = favoriteButton(paperById.get(id));
      $("results").querySelector(`[data-paper="${CSS.escape(id)}"]`).focus({ preventScroll: true });
      $("saved-count").textContent = count.format(favorites.size);
    }
  });
  for (const [id, direction] of [["previous", -1], ["next", 1]]) {
    $(id).addEventListener("click", () => {
      state.page += direction;
      render();
      window.scrollTo(0, 0);
    });
  }
  $("abstracts").addEventListener("click", () => {
    expandAbstracts = !expandAbstracts;
    $("abstracts").textContent = expandAbstracts ? "收起摘要" : "展开摘要";
    $("abstracts").setAttribute("aria-pressed", expandAbstracts);
    for (const button of $("results").querySelectorAll(".abs-toggle")) setAbstractExpanded(button, expandAbstracts);
    for (const button of $("results").querySelectorAll("[data-row-detail]")) setRowExpanded(button, expandAbstracts);
  });
  $("random").addEventListener("click", () => {
    const paper = results[Math.floor(Math.random() * results.length)];
    if (!paper) return;
    $("reader-paper").innerHTML = `${paperMeta(paper)}<h2 id="reader-title">${title(paper)}</h2>
      ${authors(paper)}${resourceLinks(paper)}<p class="abstract">${escape(paper.abstract || "暂无摘要。")}</p>`;
    $("reader").showModal();
  });
  $("copy").addEventListener("click", async () => {
    if (queryTimer) {
      clearTimeout(queryTimer);
      queryTimer = undefined;
      resetPage();
    }
    try {
      await navigator.clipboard.writeText(location.href);
    } catch {
      const input = document.createElement("textarea");
      input.value = location.href;
      input.setAttribute("readonly", "");
      input.style.position = "fixed";
      input.style.opacity = "0";
      document.body.append(input);
      input.select();
      const copied = document.execCommand("copy");
      input.remove();
      $("copy").focus();
      if (!copied) {
        window.prompt("复制当前筛选地址", location.href);
        return;
      }
    }
    notice(location.protocol === "file:" ? "已复制当前筛选的本地地址" : "已复制筛选链接");
  });
  $("csv").addEventListener("click", () => {
    const csvValue = (value) => {
      let text = String(value ?? "");
      if (/^[\s]*[=+@-]|^[\t\r\n]/.test(text)) text = "'" + text;
      return '"' + text.replace(/"/g, '""') + '"';
    };
    const records = [["Title", "Authors", "Acceptance", "Primary area", "Session", "OpenReview", "PDF", "arXiv", "GitHub", "Project"]];
    for (const paper of results) records.push([
      paper.title, paper.authors.join("; "), tierNames[paper.type], paper.area, scheduleText(paper),
      forum(paper), pdf(paper), arxiv(paper), paper.github, paper.project,
    ]);
    const body = records.map((record) => record.map(csvValue).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", body], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "neurips2026-papers.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  function notice(message) {
    $("notice").textContent = message;
    $("notice").classList.add("show");
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { $("notice").classList.remove("show"); }, 2400);
  }
  function setTheme(dark) {
    const label = dark ? "切换浅色模式" : "切换深色模式";
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    $("theme").setAttribute("aria-pressed", dark);
    $("theme").setAttribute("aria-label", label);
    $("theme").title = label;
  }
  setTheme(readStorage("dark", matchMedia("(prefers-color-scheme: dark)").matches));
  $("theme").addEventListener("click", () => {
    const dark = document.documentElement.dataset.theme !== "dark";
    setTheme(dark);
    storeValue("dark", dark);
  });
  function setDrawer(open) {
    $("sidebar").classList.toggle("open", open);
    $("backdrop").classList.toggle("show", open);
    $("open-filters").setAttribute("aria-expanded", open);
    $(open ? "close-filters" : "open-filters").focus();
  }
  $("open-filters").addEventListener("click", () => setDrawer(true));
  $("close-filters").addEventListener("click", () => setDrawer(false));
  $("backdrop").addEventListener("click", () => setDrawer(false));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && $("sidebar").classList.contains("open")) setDrawer(false);
    if (event.key === "/" && !event.target.closest("input, textarea, select, [contenteditable]") && !$("reader").open) {
      event.preventDefault();
      $("query").focus();
    }
  });
  window.addEventListener("hashchange", () => {
    clearTimeout(queryTimer);
    queryTimer = undefined;
    loadHash();
  });
  loadHash();
}

start();
