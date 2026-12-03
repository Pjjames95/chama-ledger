export const formatKES = (minorUnits) => {
  if (minorUnits === undefined || minorUnits === null) return "KES 0.00";
  return `KES ${(minorUnits / 100).toLocaleString("en-KE", { minimumFractionDigits: 2 })}`;
};

export const toMinorUnits = (kesString) => {
  if (!kesString) return 0;
  return Math.round(Number(kesString) * 100);
};