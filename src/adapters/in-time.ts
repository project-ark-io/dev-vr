/** Waits this long for something extra, then goes on without it. */
export async function inTime<T>(work: Promise<T>, milliseconds: number, otherwise: T): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(otherwise), Math.max(0, milliseconds));
  });
  const found = work.catch(() => otherwise);
  return Promise.race([found, late]).finally(() => clearTimeout(timer));
}
