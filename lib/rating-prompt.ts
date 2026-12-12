const HANDLED = '1';

export function createRatingPrompt({ read, save }: {
  read: () => Promise<string | null | undefined>;
  save: () => Promise<void>;
}) {
  let handled = false;
  let submitting = false;

  async function shouldShow() {
    if (handled || submitting) return false;
    const saved = await read();
    return !handled && !submitting && saved !== HANDLED;
  }

  async function submit(open: () => Promise<boolean>) {
    if (handled || submitting) return false;
    submitting = true;
    try {
      if (await read() === HANDLED || !await open()) return false;
      handled = true;
      await save();
      return true;
    } finally {
      submitting = false;
    }
  }

  return { shouldShow, submit };
}
