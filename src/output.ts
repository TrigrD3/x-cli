export function writeJson(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

export function collectAsync<T>(items: AsyncIterable<T>, limit: number): Promise<T[]> {
  const results: T[] = [];

  return new Promise((resolve, reject) => {
    void (async () => {
      try {
        for await (const item of items) {
          results.push(item);
          if (results.length >= limit) {
            break;
          }
        }

        resolve(results);
      } catch (error) {
        reject(error);
      }
    })();
  });
}
