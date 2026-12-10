import fs from "node:fs";
import path from "node:path";

const API_URL = "https://neyro.pro/api/public/rating-status";
const ROOT = path.resolve(import.meta.dirname, "..");

function escapeMd(text = "") {
  return String(text)
    .replace(/\|/g, "\\|")
    .replace(/\r?\n+/g, " ")
    .trim();
}

function slugAnchor(title) {
  return title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-");
}

function formatDateRu(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Europe/Moscow",
  });
}

function yesNo(flag, yesLabel = "Да", noLabel = "Нет") {
  return flag ? yesLabel : noLabel;
}

async function main() {
  const res = await fetch(API_URL, {
    headers: { "User-Agent": "ai-services-russia-status-sync/1.0" },
    signal: AbortSignal.timeout(20000),
  });

  if (!res.ok) {
    throw new Error(`API returned ${res.status} ${res.statusText}`);
  }

  const payload = await res.json();
  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    throw new Error("API returned empty services list, aborting sync");
  }

  const items = payload.items;
  const updatedDate = formatDateRu(payload.generatedAt || new Date().toISOString());

  // Save clean JSON dataset
  const dataDir = path.join(ROOT, "data");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(
    path.join(dataDir, "services.json"),
    JSON.stringify(
      {
        source: payload.source,
        catalogUrl: payload.catalogUrl,
        total: items.length,
        items,
      },
      null,
      2
    ) + "\n",
    "utf8"
  );

  const noVpnItems = items.filter((s) => !s.needsVpn);
  const ruCardsItems = items.filter((s) => s.acceptsRuCards);
  const freeTierItems = items.filter((s) => s.hasFreeTier);

  // Group by primary category
  const byCategory = new Map();
  for (const item of items) {
    const cat = item.category || "Другое";
    if (!byCategory.has(cat)) byCategory.set(cat, []);
    byCategory.get(cat).push(item);
  }
  const categories = [...byCategory.entries()].sort((a, b) => b[1].length - a[1].length);

  const lines = [];
  lines.push("# Статус доступности ИИ-сервисов в России");
  lines.push("");
  lines.push(
    `![Сервисов](https://img.shields.io/badge/сервисов-${items.length}-2563eb) ` +
      `![Без VPN](https://img.shields.io/badge/без_VPN-${noVpnItems.length}-16a34a) ` +
      `![Карты РФ](https://img.shields.io/badge/карты_РФ-${ruCardsItems.length}-0f766e) ` +
      `![Бесплатный тариф](https://img.shields.io/badge/бесплатно-${freeTierItems.length}-6366f1) ` +
      `![Обновлено](https://img.shields.io/badge/обновлено-${encodeURIComponent(updatedDate)}-4b5563)`
  );
  lines.push("");
  lines.push(
    "Регулярно обновляемая таблица и JSON-датасет доступности популярных нейросетей и ИИ-инструментов из России: требуется ли VPN, принимаются ли российские карты, есть ли бесплатный тариф и актуальные цены."
  );
  lines.push("");
  lines.push(
    "> Подробные редакционные обзоры, скриншоты, отзывы пользователей и интерактивные фильтры — в [Рейтинге ИИ-сервисов Нейро.PRO](https://neyro.pro/rating). Если нужно оплатить зарубежную подписку, актуальные условия по картам собраны в [калькуляторе зарубежных карт](https://neyro.pro/cards). Сырой JSON-файл для скриптов и ботов: [`data/services.json`](./data/services.json)."
  );
  lines.push("");
  lines.push("## Содержание");
  lines.push("");
  lines.push(`- [Топ сервисов без VPN](#топ-сервисов-без-vpn) (${noVpnItems.length})`);
  for (const [cat, list] of categories) {
    lines.push(`- [${cat}](#${slugAnchor(cat)}) (${list.length})`);
  }
  lines.push("");

  // Quick table: top services working without VPN
  lines.push("## Топ сервисов без VPN");
  lines.push("");
  lines.push("| Сервис | Категория | Оценка | Карты РФ | Бесплатно | Цена | Описание |");
  lines.push("|---|---|---:|:---:|:---:|---|---|");
  for (const s of noVpnItems.slice(0, 20)) {
    const nameLink = `[**${escapeMd(s.name)}**](${s.reviewUrl})`;
    const score = s.stars > 0 ? s.stars.toFixed(1) : "—";
    const price = escapeMd(s.priceShort || "—");
    const desc = escapeMd(s.tagline).slice(0, 120);
    lines.push(
      `| ${nameLink} | ${escapeMd(s.category)} | ${score} | ${yesNo(s.acceptsRuCards)} | ${yesNo(s.hasFreeTier)} | ${price} | ${desc} |`
    );
  }
  lines.push("");

  // Full breakdown by category
  for (const [cat, list] of categories) {
    lines.push(`## ${cat}`);
    lines.push("");
    lines.push("| Сервис | Оценка | Доступ из РФ | Карты РФ | Бесплатно | Цена | Кратко |");
    lines.push("|---|---:|:---:|:---:|:---:|---|---|");
    for (const s of list) {
      const nameLink = `[**${escapeMd(s.name)}**](${s.reviewUrl})`;
      const score = s.stars > 0 ? s.stars.toFixed(1) : "—";
      const access = s.needsVpn ? "Нужен VPN" : "Без VPN";
      const price = escapeMd(s.priceShort || "—");
      const desc = escapeMd(s.tagline).slice(0, 130);
      lines.push(
        `| ${nameLink} | ${score} | ${access} | ${yesNo(s.acceptsRuCards)} | ${yesNo(s.hasFreeTier)} | ${price} | ${desc} |`
      );
    }
    lines.push("");
  }

  lines.push("---");
  lines.push("");
  lines.push(
    `Данные синхронизируются автоматически раз в неделю из открытого API [Нейро.PRO](https://neyro.pro/rating). Заметили неточность или изменение статуса? Откройте [Issue](./CONTRIBUTING.md).`
  );
  lines.push("");

  fs.writeFileSync(path.join(ROOT, "README.md"), lines.join("\n"), "utf8");
  console.log(`Synced ${items.length} services across ${categories.length} categories.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
