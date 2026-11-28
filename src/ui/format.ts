const rupiah = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

export const formatRupiah = (amount: number) => rupiah.format(amount);

/** 24-hour clock with the Indonesian dot separator, e.g. 08.05. */
export const formatClock = (hour: number, minute: number) =>
  `${String(hour).padStart(2, '0')}.${String(minute).padStart(2, '0')}`;

const signedDecimal = new Intl.NumberFormat('id-ID', {
  maximumFractionDigits: 1,
  signDisplay: 'exceptZero',
});

/** e.g. +2,5 or −3,6 */
export const formatSigned = (value: number) => signedDecimal.format(value);
