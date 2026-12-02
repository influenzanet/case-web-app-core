// The backend answers from the same decision function the backend services use, so the web
// follows the backend configuration with no static file to copy or keep in sync.
const PLATFORM_CONFIG_PATH = '/v1/platform-config';

// Waits before each new attempt after a failure that may pass: the request never got an answer,
// or the server answered with an error of its own. Once they are used up the caller gets false
// for now, and the next caller starts over.
export const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 16000];

// What the site needs to know about an instance before anyone logs in.
export interface PlatformConfig {
  whatsAppEnabled: boolean;
  // Country calling codes ("+39") a phone number may have; empty means every country.
  allowedPhoneCountryCodes: string[];
  // Only mobile phone numbers are accepted.
  mobilePhonesOnly: boolean;
}

// The answer whenever the backend could not be read or said something unexpected: WhatsApp
// stays hidden, so the phone controls (and with them the country codes) are not shown at all.
const HIDDEN: PlatformConfig = { whatsAppEnabled: false, allowedPhoneCountryCodes: [], mobilePhonesOnly: false };

// A calling code is "+" and one to three digits, never starting with zero.
const COUNTRY_CODE = /^\+[1-9]\d{0,2}$/;

// One promise per instance id. An answer is kept for the whole page load; a read that ended in
// a failure is dropped, so one failure does not hide WhatsApp until the page is reloaded.
const configByInstance = new Map<string, Promise<PlatformConfig>>();

const platformConfigUrl = (instanceId: string): string =>
  (process.env.REACT_APP_API_BASE_URL ?? '') +
  PLATFORM_CONFIG_PATH +
  '?instance=' +
  encodeURIComponent(instanceId);

// What one request learned: the backend's answer, or a failure worth another attempt.
type Attempt = { answer: PlatformConfig } | { retry: true };

// Only an explicit true turns WhatsApp on: anything unexpected keeps it hidden. Entries of the
// country list that are not a calling code are dropped; the backend refuses the other countries
// anyway, so the list only decides what the site offers.
const toPlatformConfig = (config: unknown): PlatformConfig => {
  if (config === null || typeof config !== 'object') {
    return HIDDEN;
  }
  const { whatsAppEnabled, allowedPhoneCountryCodes, mobilePhonesOnly } = config as Record<string, unknown>;
  return {
    whatsAppEnabled: whatsAppEnabled === true,
    allowedPhoneCountryCodes: Array.isArray(allowedPhoneCountryCodes)
      ? allowedPhoneCountryCodes.filter(
          (code): code is string => typeof code === 'string' && COUNTRY_CODE.test(code),
        )
      : [],
    // Like whatsAppEnabled, only an explicit true; the backend enforces the rule either way.
    mobilePhonesOnly: mobilePhonesOnly === true,
  };
};

const readOnce = async (instanceId: string): Promise<Attempt> => {
  let response: Response;
  try {
    response = await fetch(platformConfigUrl(instanceId));
  } catch (error) {
    console.warn('platform config could not be read, WhatsApp stays hidden for now:', error);
    return { retry: true };
  }
  if (response.status >= 500 || response.status === 429) {
    console.warn('platform config could not be read, WhatsApp stays hidden for now: status', response.status);
    return { retry: true };
  }
  // Any other refusal (unknown instance, missing route) is the answer: asking again changes nothing.
  if (!response.ok) {
    return { answer: HIDDEN };
  }
  try {
    return { answer: toPlatformConfig(await response.json()) };
  } catch (error) {
    console.warn('platform config is not valid JSON, WhatsApp stays hidden:', error);
    return { answer: HIDDEN };
  }
};

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const readWithRetries = async (instanceId: string): Promise<PlatformConfig> => {
  for (let attempt = 0; ; attempt++) {
    const result = await readOnce(instanceId);
    if ('answer' in result) {
      return result.answer;
    }
    if (attempt >= RETRY_DELAYS_MS.length) {
      configByInstance.delete(instanceId);
      return HIDDEN;
    }
    await wait(RETRY_DELAYS_MS[attempt]);
  }
};

// Shared by every caller asking about the same instance, while it is being read and after.
export const getPlatformConfig = (instanceId: string): Promise<PlatformConfig> => {
  const cached = configByInstance.get(instanceId);
  if (cached !== undefined) {
    return cached;
  }
  const promise = readWithRetries(instanceId);
  configByInstance.set(instanceId, promise);
  return promise;
};

export const isWhatsAppEnabled = async (instanceId: string): Promise<boolean> =>
  (await getPlatformConfig(instanceId)).whatsAppEnabled;

// The country codes the phone input offers; empty means every country it knows.
export const getAllowedPhoneCountryCodes = async (instanceId: string): Promise<string[]> =>
  (await getPlatformConfig(instanceId)).allowedPhoneCountryCodes;

// The rules a phone number must meet on the instance, as the phone input applies them.
export interface PhoneNumberRules {
  allowedCountryCodes: string[];
  mobileOnly: boolean;
}

export const getPhoneNumberRules = async (instanceId: string): Promise<PhoneNumberRules> => {
  const config = await getPlatformConfig(instanceId);
  return { allowedCountryCodes: config.allowedPhoneCountryCodes, mobileOnly: config.mobilePhonesOnly };
};
