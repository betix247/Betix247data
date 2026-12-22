export type NavigationItem = {
  label: string;
  href: string;
  path: string;
  placeholder?: boolean;
};

export const mainItems: NavigationItem[] = [
  { label: "Dashboard", href: "/dashboard", path: "M3 10.5 12 3l9 7.5M5 9v11h14V9M9 20v-6h6v6" },
  { label: "Add Bank", href: "/add-bank", path: "M3 9 12 4l9 5H3ZM5 9v8m5-8v8m4-8v4M3 18h10M3 21h10M18 15v6m-3-3h6" },
  { label: "Add user", href: "/add-user", path: "M15 20v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM19 8v6M16 11h6" },
  { label: "Clients", href: "/user-data", path: "M8 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 21v-2a6 6 0 0 1 12 0v2M16 5h6M19 2v6M17 13h5M17 17h5" },
  { label: "Bonus", href: "/bonus", path: "M12 3v18M5 8h10.5a3.5 3.5 0 0 1 0 7H8.5a3.5 3.5 0 0 0 0 7H19M8 3h8" },
  { label: "Deposit", href: "/deposit", path: "M4 13v6h16v-6M12 3v11m-4-4 4 4 4-4M7 17h2" },
  { label: "Withdraw", href: "/withdraw", path: "M4 13v6h16v-6M12 14V3m-4 4 4-4 4 4M7 17h2" },
];

export const documentItems: NavigationItem[] = [
  { label: "Deposit data", href: "/deposit-data", path: "M5 3h9l5 5v13H5zM14 3v5h5M12 10v7m-3-3 3 3 3-3" },
  { label: "Withdraw data", href: "/withdraw-data", path: "M5 3h9l5 5v13H5zM14 3v5h5M12 17v-7m-3 3 3-3 3 3" },
  { label: "Reports", href: "/reports", path: "M4 20h16M6 17v-5h3v5M11 17V8h3v9M16 17V4h3v13" },
  { label: "Client Data", href: "/client-data", path: "M5 3h9l5 5v13H5zM14 3v5h5M8 11l1 6 2-4 2 4 1-6M16 12h1" },
  { label: "Follow up", href: "/follow-up", path: "M4 20h16M6 17v-5h3v5M11 17V8h3v9M16 17V4h3v13" },
];

export const placeholderItems = [...mainItems, ...documentItems].filter((item) => item.placeholder);
