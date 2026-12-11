// lib/client-payments-seed.ts
// Starting data taken from the payments spreadsheet.
// Used only until the Laravel API exists.

type SeedPayment = [date: string, purpose: string, amount: number];

export const CLIENT_SEED: {
  name: string;
  notes: string | null;
  payments: SeedPayment[];
}[] = [
  {
    name: "Hilee Tumbler",
    notes: null,
    payments: [
      ["2026-03-25", "Social Media Management - April 2026", 30000],
      ["2026-04-06", "Social Media Management - May 2026", 30000],
      ["2026-04-06", "Social Media Management - June 2026", 30000],
      ["2026-04-24", "Social Media Management - July to September 2026", 90000],
      ["2026-06-25", "Website Development (Full Payment)", 70000],
      [
        "2026-11-25",
        "Social Media Management - October to November 2026",
        60000,
      ],
    ],
  },
  {
    name: "Whole Love Sanitary",
    notes: null,
    payments: [
      ["2026-03-25", "Social Media Management - April 2026", 38000],
      ["2026-05-14", "Social Media Management - May 2026", 38000],
      ["2026-05-26", "Website Development (Full Payment)", 70000],
      ["2026-06-16", "Social Media Management - June 2026", 38000],
      ["2026-07-14", "Social Media Management - July 2026", 38000],
      ["2026-08-06", "Social Media Management - August 2026", 38000],
      ["2026-11-24", "Social Media Management - September 2027", 38000],
    ],
  },
  {
    name: "Hi Beauty Spa",
    notes: "Confirm if for billing - website 6 months contract 30k.",
    payments: [
      ["2026-03-25", "Social Media Management - April 2026", 25000],
      ["2026-03-25", "Website Development - April 2026", 30000],
      ["2026-05-14", "Social Media Management - May 2026", 25000],
      ["2026-05-14", "Website Development - May 2026", 30000],
      [
        "2026-06-16",
        "Website Development - June 2026 + Boosting (10,000)",
        35000,
      ],
      ["2026-07-16", "Website Development - July 2026", 25000],
    ],
  },
  {
    name: "HK Wonton Noodles",
    notes: null,
    payments: [["2026-06-16", "Social Media Management - June 2026", 40000]],
  },
  {
    name: "Novatide Squishy",
    notes: null,
    payments: [["2026-06-16", "Social Media Management - June 2026", 10000]],
  },
  {
    name: "Quanta Paper",
    notes: "For billing - to confirm amount to Sir Gel.",
    payments: [
      ["2026-07-27", "Website Development (50% DP)", 40000],
      ["2026-08-10", "Website Development (50% DP)", 127400],
    ],
  },
  {
    name: "Dr. Dental Care",
    notes: "For billing: 90,000.00",
    payments: [["2026-07-31", "Website Development (50% DP)", 90000]],
  },
  {
    name: "Denver's Clothing",
    notes: null,
    payments: [
      ["2026-04-21", "Social Media Management - April 2026", 33600],
      ["2026-05-18", "Social Media Management - May 2026", 33600],
      ["2026-07-10", "Social Media Management - June 2026", 33600],
    ],
  },
  {
    name: "Hero Serviced Office",
    notes: null,
    payments: [
      ["2026-06-25", "Website Development - June 2026", 5793.28],
      ["2026-07-31", "Website Development - July 2026", 5806.43],
      ["2026-08-27", "Website Development - August 2026", 5806.43],
      ["2026-10-22", "Website Development - September 2026", 5806.43],
      ["2026-10-22", "Website Development - October 2026", 5806.43],
    ],
  },
];
