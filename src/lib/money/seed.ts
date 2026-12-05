import { CAT, WALLET } from "./catalog.ts";
import { uid } from "./format.ts";
import { addDays, addMonthsClamped, cycleContaining, parseISODate, shiftCycle } from "./period.ts";
import type { Budget, Category, Ledger, Profile, RecurringRule, Transaction, Wallet } from "./types.ts";

const STAMP = "2026-01-01T00:00:00.000Z";

function category(
  id: string,
  name: string,
  icon: string,
  type: Category["type"],
  parentId: string | null,
  isSystem: boolean,
): Category {
  return { id, name, icon, type, parentId, isSystem, createdAt: STAMP };
}

export function seedCategories(): Category[] {
  return [
    category(CAT.expOther, "Pengeluaran lain", "circle-ellipsis", "expense", null, true),
    category(CAT.expTransfer, "Transfer keluar", "arrow-up-right", "expense", null, true),
    category(CAT.expInterest, "Bayar bunga", "percent", "expense", null, true),
    category(CAT.expUncat, "Tanpa kategori", "circle-help", "expense", null, true),
    category(CAT.incOther, "Pemasukan lain", "circle-ellipsis", "income", null, true),
    category(CAT.incTransfer, "Transfer masuk", "arrow-down-left", "income", null, true),
    category(CAT.incInterest, "Bunga diterima", "percent", "income", null, true),
    category(CAT.incUncat, "Tanpa kategori", "circle-help", "income", null, true),
    category(CAT.loan, "Piutang", "hand-coins", "debt_loan", null, true),
    category(CAT.repayment, "Pelunasan", "undo-2", "debt_loan", null, true),
    category(CAT.collection, "Penagihan", "hand-coins", "debt_loan", null, true),
    category(CAT.debt, "Utang", "landmark", "debt_loan", null, true),
    category(CAT.food, "Makanan & Minuman", "utensils", "expense", null, false),
    category(CAT.breakfast, "Sarapan", "coffee", "expense", CAT.food, false),
    category(CAT.transport, "Transportasi", "car", "expense", null, false),
    category(CAT.ride, "Gojek / Grab", "bike", "expense", CAT.transport, false),
    category(CAT.bills, "Tagihan", "receipt", "expense", null, false),
    category(CAT.pulsa, "Pulsa / Paket", "smartphone", "expense", CAT.bills, false),
    category(CAT.shop, "Belanja", "shopping-bag", "expense", null, false),
    category(CAT.fun, "Hiburan", "clapperboard", "expense", null, false),
    category(CAT.health, "Kesehatan", "heart-pulse", "expense", null, false),
    category(CAT.edu, "Pendidikan", "graduation-cap", "expense", null, false),
    category(CAT.family, "Keluarga", "users", "expense", null, false),
    category(CAT.giftExp, "Hadiah", "gift", "expense", null, false),
    category(CAT.salary, "Gaji", "banknote", "income", null, false),
    category(CAT.bonus, "Bonus", "sparkles", "income", null, false),
    category(CAT.freelance, "Freelance", "briefcase", "income", null, false),
    category(CAT.giftInc, "Hadiah", "gift", "income", null, false),
    category(CAT.invest, "Investasi", "trending-up", "income", null, false),
  ];
}

function blankProfile(partial: Partial<Profile>): Profile {
  return {
    name: "",
    firstDayOfMonth: 1,
    locale: "id",
    baseCurrency: "IDR",
    pinEnabled: false,
    pinHash: null,
    pinSalt: null,
    hideAmounts: false,
    autoLock: "1m",
    dark: false,
    insiderOnTop: false,
    onboarded: false,
    ...partial,
  };
}

export function freshLedger(name: string, firstDay: number): Ledger {
  const cash: Wallet = {
    id: uid("wal"),
    name: "Tunai",
    icon: "wallet",
    type: "cash",
    includeInTotal: true,
    openingBalance: 0,
    creditLimit: null,
    dueDay: null,
    goalAmount: null,
    goalDeadline: null,
    sortOrder: 0,
    archived: false,
    createdAt: new Date().toISOString(),
  };
  return {
    profile: blankProfile({ name, firstDayOfMonth: firstDay, onboarded: true }),
    wallets: [cash],
    categories: seedCategories(),
    inactiveLinks: [],
    transactions: [],
    budgets: [],
    rules: [],
    alerts: [],
    meta: { demo: false, lastWalletId: cash.id, lastCategoryId: CAT.food },
  };
}

function wallet(
  id: string,
  name: string,
  icon: string,
  type: Wallet["type"],
  openingBalance: number,
  sortOrder: number,
  extra: Partial<Wallet> = {},
): Wallet {
  return {
    id,
    name,
    icon,
    type,
    includeInTotal: true,
    openingBalance,
    creditLimit: null,
    dueDay: null,
    goalAmount: null,
    goalDeadline: null,
    sortOrder,
    archived: false,
    createdAt: STAMP,
    ...extra,
  };
}

function row(
  id: string,
  walletId: string,
  categoryId: string,
  amount: number,
  direction: Transaction["direction"],
  date: string,
  note: string,
  extra: Partial<Transaction> = {},
): Transaction {
  return {
    id,
    walletId,
    categoryId,
    amount,
    direction,
    date,
    note,
    excludeFromReport: false,
    transferGroupId: null,
    destinationWalletId: null,
    transferLeg: null,
    recurringRuleId: null,
    splitParentId: null,
    splitContainer: false,
    createdAt: `${date}T08:00:00.000Z`,
    updatedAt: `${date}T08:00:00.000Z`,
    deletedAt: null,
    ...extra,
  };
}

type Spend = { daysAgo: number; amount: number; categoryId: string; walletId: string; note: string };

const CURRENT_SPEND: Spend[] = [
  { daysAgo: 21, amount: 35000, categoryId: CAT.breakfast, walletId: WALLET.cash, note: "Bubur ayam" },
  { daysAgo: 18, amount: 62000, categoryId: CAT.food, walletId: WALLET.cash, note: "Makan siang kantor" },
  { daysAgo: 16, amount: 28000, categoryId: CAT.breakfast, walletId: WALLET.gopay, note: "Kopi susu" },
  { daysAgo: 15, amount: 450000, categoryId: CAT.food, walletId: WALLET.bank, note: "Belanja mingguan" },
  { daysAgo: 13, amount: 75000, categoryId: CAT.food, walletId: WALLET.cash, note: "Makan malam" },
  { daysAgo: 11, amount: 280000, categoryId: CAT.fun, walletId: WALLET.credit, note: "Tiket konser" },
  { daysAgo: 10, amount: 32000, categoryId: CAT.breakfast, walletId: WALLET.cash, note: "Roti bakar" },
  { daysAgo: 9, amount: 150000, categoryId: CAT.transport, walletId: WALLET.bank, note: "Bensin Pertamax" },
  { daysAgo: 8, amount: 485000, categoryId: CAT.bills, walletId: WALLET.bank, note: "Listrik PLN" },
  { daysAgo: 8, amount: 88000, categoryId: CAT.food, walletId: WALLET.gopay, note: "Ayam bakar" },
  { daysAgo: 7, amount: 45000, categoryId: CAT.ride, walletId: WALLET.gopay, note: "Gojek ke kantor" },
  { daysAgo: 6, amount: 890000, categoryId: CAT.shop, walletId: WALLET.credit, note: "Tokopedia — kebutuhan rumah" },
  { daysAgo: 5, amount: 175000, categoryId: CAT.health, walletId: WALLET.bank, note: "Apotek" },
  { daysAgo: 4, amount: 85000, categoryId: CAT.fun, walletId: WALLET.credit, note: "Bioskop" },
  { daysAgo: 3, amount: 120000, categoryId: CAT.pulsa, walletId: WALLET.gopay, note: "Paket data" },
  { daysAgo: 3, amount: 210000, categoryId: CAT.food, walletId: WALLET.bank, note: "Makan keluarga" },
  { daysAgo: 2, amount: 520000, categoryId: CAT.food, walletId: WALLET.bank, note: "Groceries akhir pekan" },
  { daysAgo: 2, amount: 15000, categoryId: CAT.transport, walletId: WALLET.cash, note: "Parkir" },
  { daysAgo: 1, amount: 38000, categoryId: CAT.ride, walletId: WALLET.gopay, note: "Grab pulang" },
  { daysAgo: 1, amount: 64000, categoryId: CAT.food, walletId: WALLET.cash, note: "Warteg" },
];

export function buildDemo(today: string): Ledger {
  const cycle = cycleContaining(today, 1);
  const previous = [1, 2, 3].map((back) => shiftCycle(cycle.start, 1, -back));
  const dueDay = Math.min(28, Math.max(1, parseISODate(addDays(today, 4)).getDate()));
  const yearEnd = `${parseISODate(today).getFullYear()}-12-31`;

  const wallets: Wallet[] = [
    wallet(WALLET.cash, "Tunai", "wallet", "cash", 450_000, 0),
    wallet(WALLET.bank, "BCA", "landmark", "bank", 6_200_000, 1),
    wallet(WALLET.gopay, "GoPay", "smartphone", "ewallet", 1_200_000, 2),
    wallet(WALLET.credit, "Kartu Kredit", "credit-card", "credit", 0, 3, {
      creditLimit: 12_000_000,
      dueDay,
    }),
    wallet(WALLET.goal, "Dana Darurat", "target", "goal", 2_800_000, 4, {
      goalAmount: 10_000_000,
      goalDeadline: yearEnd,
    }),
  ];

  const transactions: Transaction[] = [];
  const pushSpend = (date: string, spend: Spend, scale: number, id: string) => {
    if (date > today || date < "2000-01-01") return;
    transactions.push(
      row(id, spend.walletId, spend.categoryId, Math.max(1000, Math.round((spend.amount * scale) / 1000) * 1000), "out", date, spend.note),
    );
  };

  for (const spend of CURRENT_SPEND) {
    const date = addDays(today, -spend.daysAgo);
    if (date < cycle.start || date > today) continue;
    pushSpend(date, spend, 1, `tx_${spend.daysAgo}_${spend.categoryId}`);
  }

  previous.forEach((range, index) => {
    const scale = 0.72 - index * 0.06;
    for (const spend of CURRENT_SPEND) {
      if (spend.daysAgo > 24) continue;
      const date = addDays(range.end, -spend.daysAgo);
      if (date < range.start || date > range.end) continue;
      pushSpend(date, spend, scale, `tx_p${index}_${spend.daysAgo}_${spend.categoryId}`);
    }
    if (range.start <= today) {
      transactions.push(
        row(`tx_gaji_${index}`, WALLET.bank, CAT.salary, 15_000_000, "in", range.start, "Gaji bulanan"),
      );
    }
  });

  if (cycle.start <= today) {
    transactions.push(row("tx_gaji_now", WALLET.bank, CAT.salary, 15_000_000, "in", cycle.start, "Gaji bulanan"));
  }
  const freelanceDate = addDays(today, -13);
  if (freelanceDate >= cycle.start && freelanceDate <= today) {
    transactions.push(row("tx_freelance", WALLET.bank, CAT.freelance, 2_500_000, "in", freelanceDate, "Proyek landing page"));
  }

  const transfer = (id: string, date: string, from: string, to: string, amount: number, note: string) => {
    if (date < cycle.start || date > today) return;
    const group = `tg_${id}`;
    transactions.push(
      row(`${id}_out`, from, CAT.expTransfer, amount, "transfer", date, note, {
        transferGroupId: group,
        transferLeg: "source",
        destinationWalletId: to,
      }),
      row(`${id}_in`, to, CAT.incTransfer, amount, "transfer", date, note, {
        transferGroupId: group,
        transferLeg: "dest",
      }),
    );
  };
  transfer("tf_cash", addDays(today, -3), WALLET.bank, WALLET.cash, 800_000, "Tarik tunai");
  transfer("tf_gopay", addDays(today, -7), WALLET.bank, WALLET.gopay, 250_000, "Isi GoPay");
  transfer("tf_goal", addDays(today, -10), WALLET.bank, WALLET.goal, 500_000, "Nabung darurat");

  const excludedDate = addDays(today, -1);
  if (excludedDate >= cycle.start) {
    transactions.push(
      row("tx_reimburse", WALLET.cash, CAT.expOther, 150_000, "out", excludedDate, "Patungan teman — nanti diganti", {
        excludeFromReport: true,
      }),
    );
  }

  const loanDate = previous[0]?.start ? addDays(previous[0].start, 6) : addDays(today, -40);
  transactions.push(row("tx_loan_adi", WALLET.bank, CAT.loan, 500_000, "out", loanDate, "Pinjam ke Adi"));

  const budgets: Budget[] = [
    {
      id: "bdg_food",
      name: "Makanan & Minuman",
      walletScope: "all",
      walletId: null,
      periodType: "month",
      startDate: cycle.start,
      endDate: cycle.end,
      amount: 2_000_000,
      mode: "single_category",
      categoryIds: [CAT.food],
      isFinished: false,
      createdAt: STAMP,
    },
    {
      id: "bdg_transport",
      name: "Transportasi",
      walletScope: "all",
      walletId: null,
      periodType: "month",
      startDate: cycle.start,
      endDate: cycle.end,
      amount: 800_000,
      mode: "single_category",
      categoryIds: [CAT.transport],
      isFinished: false,
      createdAt: STAMP,
    },
    {
      id: "bdg_fun",
      name: "Hiburan",
      walletScope: "all",
      walletId: null,
      periodType: "month",
      startDate: cycle.start,
      endDate: cycle.end,
      amount: 250_000,
      mode: "single_category",
      categoryIds: [CAT.fun],
      isFinished: false,
      createdAt: STAMP,
    },
    {
      id: "bdg_bills",
      name: "Tagihan",
      walletScope: "all",
      walletId: null,
      periodType: "month",
      startDate: cycle.start,
      endDate: cycle.end,
      amount: 1_500_000,
      mode: "single_category",
      categoryIds: [CAT.bills],
      isFinished: false,
      createdAt: STAMP,
    },
    {
      id: "bdg_pulsa",
      name: "Pulsa / Paket",
      walletScope: "all",
      walletId: null,
      periodType: "month",
      startDate: cycle.start,
      endDate: cycle.end,
      amount: 150_000,
      mode: "single_category",
      categoryIds: [CAT.pulsa],
      isFinished: false,
      createdAt: STAMP,
    },
    {
      id: "bdg_all",
      name: "Semua kategori",
      walletScope: "all",
      walletId: null,
      periodType: "month",
      startDate: cycle.start,
      endDate: cycle.end,
      amount: 6_000_000,
      mode: "all_categories",
      categoryIds: [],
      isFinished: false,
      createdAt: STAMP,
    },
  ];

  const rules: RecurringRule[] = [
    {
      id: "rule_internet",
      walletId: WALLET.bank,
      categoryId: CAT.bills,
      amount: 329_000,
      note: "Internet rumah",
      direction: "out",
      frequency: "monthly",
      interval: 1,
      startDate: addMonthsClamped(today, -2),
      endDate: null,
      remindDaysBefore: 1,
      nextRunAt: addDays(today, 1),
      isActive: true,
    },
    {
      id: "rule_pln",
      walletId: WALLET.bank,
      categoryId: CAT.bills,
      amount: 485_000,
      note: "Listrik PLN",
      direction: "out",
      frequency: "monthly",
      interval: 1,
      startDate: addMonthsClamped(today, -3),
      endDate: null,
      remindDaysBefore: 3,
      nextRunAt: addMonthsClamped(addDays(today, -8), 1),
      isActive: true,
    },
  ];

  return {
    profile: blankProfile({ name: "Alya", firstDayOfMonth: 1, onboarded: true }),
    wallets,
    categories: seedCategories(),
    inactiveLinks: [],
    transactions,
    budgets,
    rules,
    alerts: [],
    meta: { demo: true, lastWalletId: WALLET.cash, lastCategoryId: CAT.food },
  };
}
