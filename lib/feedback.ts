import axios, { isAxiosError } from 'axios';

const FEEDBACK_URL = 'https://core.deepswapper.com/send-app-feedback';

export async function sendFeedback(
  feedback: string,
  email: string,
  uid?: string,
  mediaUrl?: string,
): Promise<void> {
  const payload = {
    feedback,
    uid,
    email,
    mediaUrl,
    type: 'ColorApp',
  };
  const startedAt = Date.now();

  console.log('[feedback-api] request:start', {
    requestUrl: FEEDBACK_URL,
    method: 'POST',
    payload: { ...payload, feedback: `${feedback.slice(0, 80)}${feedback.length > 80 ? '…' : ''}`, feedbackLength: feedback.length },
  });

  try {
    const response = await axios.post(FEEDBACK_URL, payload, {
      headers: { 'Content-Type': 'application/json' },
      timeout: 15000,
    });

    console.log('[feedback-api] request:response', {
      requestUrl: FEEDBACK_URL,
      status: response.status,
      durationMs: Date.now() - startedAt,
      responseData: response.data,
    });

    if (response.status !== 200) {
      throw new Error('Unable to send feedback');
    }

    console.log('[feedback-api] request:success', { requestUrl: FEEDBACK_URL, durationMs: Date.now() - startedAt });
  } catch (error) {
    const axiosError = isAxiosError(error) ? error : null;
    console.error('[feedback-api] request:error', {
      requestUrl: FEEDBACK_URL,
      durationMs: Date.now() - startedAt,
      message: axiosError?.message || (error instanceof Error ? error.message : 'Unknown error'),
      code: axiosError?.code,
      status: axiosError?.response?.status,
      responseData: axiosError?.response?.data,
    });
    throw error;
  }
}
