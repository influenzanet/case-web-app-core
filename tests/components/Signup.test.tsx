/**
 * @jest-environment jsdom
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';

import Signup from '../../src/components/dialogs/GlobalDialogs/Signup';
import { signupWithEmailRequest } from '../../src/api/authAPI';
import dialogReducer from '../../src/store/dialogSlice';
import userReducer from '../../src/store/userSlice';
import configReducer from '../../src/store/configSlice';
import { useWhatsAppEnabled } from '../../src/hooks/useWhatsAppEnabled';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'it' } }),
  Trans: ({ i18nKey }: { i18nKey: string }) => <span>{i18nKey}</span>,
}));
jest.mock('../../src/hooks/useTranslatedMarkdown', () => ({
  useTranslatedMarkdown: () => ({ content: 'consent text' }),
}));
jest.mock('react-google-recaptcha', () => () => null);
jest.mock('react-router-dom', () => ({
  useHistory: () => ({ push: jest.fn() }),
}));
jest.mock('../../src/api/authAPI', () => ({
  signupWithEmailRequest: jest.fn(),
}));
jest.mock('../../src/api/userAPI', () => ({
  getUserReq: jest.fn(),
}));
jest.mock('../../src/api/instances/authenticatedApi', () => ({
  setDefaultAccessTokenHeader: jest.fn(),
  resetApiAuth: jest.fn(),
}));
jest.mock('../../src/hooks/useWhatsAppEnabled', () => ({
  useWhatsAppEnabled: jest.fn(),
}));

// WhatsApp is enabled on the platform unless a test says otherwise.
beforeEach(() => {
  (useWhatsAppEnabled as jest.Mock).mockReturnValue(true);
});

// The dialog only renders when the dialog slice says it is the open one.
const openSignupState = {
  dialog: { config: { type: 'signup' } },
  config: { instanceId: 'italy', languages: [], avatars: [] },
};

// The dialog goes into a portal, so assertions run against baseElement, not container.
const renderSignup = () => {
  const store = configureStore({
    reducer: { dialog: dialogReducer, user: userReducer, config: configReducer },
    preloadedState: openSignupState,
  });
  const ui = () => (
    <Provider store={store}>
      <Signup />
    </Provider>
  );
  const result = render(ui());
  return { ...result, rerenderSignup: () => result.rerender(ui()) };
};

// What the dialog sent with its first signup request.
const sentSignup = () => (signupWithEmailRequest as jest.Mock).mock.calls[0][0];

const PHONE_ERROR = 'addPhone.phoneValidation.tooShort';

const phoneField = () =>
  screen.getByPlaceholderText('signup.phoneInputPlaceholdersignup.phoneOptionalWithExplanation');

const submitButton = (root: HTMLElement) =>
  root.querySelector('button[type="submit"]') as HTMLButtonElement;

const acceptThePrivacyPolicy = (root: HTMLElement) => {
  // Ticking the box opens the consent dialog; acceptance happens inside it.
  fireEvent.click(root.querySelector('#acceptPrivacyConsent') as HTMLInputElement);
  const acceptButton = () =>
    screen.getByText('privacyConsent.acceptBtn').closest('button') as HTMLButtonElement;
  // The dialog unlocks its accept button once the text is scrolled to within a few pixels of the
  // end. jsdom reports every element as zero-height, which already counts as the end, so a single
  // scroll event is enough to reach the state a reader reaches by scrolling.
  fireEvent.scroll(acceptButton().closest('.modal')?.querySelector('.overflow-auto') as Element);
  fireEvent.click(acceptButton());
};

// Everything the form needs except the phone, which is the optional field under test.
const fillTheRequiredFields = (root: HTMLElement) => {
  fireEvent.change(root.querySelector('#signupEmail') as HTMLInputElement, {
    target: { value: 'partecipante@example.org' },
  });
  fireEvent.change(root.querySelector('#signupPW') as HTMLInputElement, {
    target: { value: 'Passw0rd!2026' },
  });
  fireEvent.change(root.querySelector('#signupConfirmPw') as HTMLInputElement, {
    target: { value: 'Passw0rd!2026' },
  });
  acceptThePrivacyPolicy(root);
};

describe('Signup dialog, a phone number already on another account', () => {
  const recaptchaFlag = process.env.REACT_APP_USE_RECAPTCHA;
  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.REACT_APP_USE_RECAPTCHA;
  });
  afterAll(() => {
    if (recaptchaFlag === undefined) {
      delete process.env.REACT_APP_USE_RECAPTCHA;
    } else {
      process.env.REACT_APP_USE_RECAPTCHA = recaptchaFlag;
    }
  });

  // A taken phone is answered like a duplicate e-mail, and the interface must not tell the two
  // apart: a message naming the phone would turn the signup form into a membership oracle,
  // where anyone could learn whether a number belongs to a participant.
  it('never names the phone number as the reason a signup was refused', async () => {
    (signupWithEmailRequest as jest.Mock).mockRejectedValue({
      response: { status: 409, data: { error: 'phone number already registered' } },
    });
    const { baseElement } = renderSignup();
    const root = baseElement as HTMLElement;
    fillTheRequiredFields(root);
    fireEvent.change(phoneField(), { target: { value: '3316221419' } });
    fireEvent.blur(phoneField());

    fireEvent.click(submitButton(root));

    expect(await screen.findByText('dialogs:signup.errors.unknown')).toBeInTheDocument();
    expect(screen.queryByText('dialogs:signup.errors.phoneAlreadyRegistered')).toBeNull();
  });
});

describe('Signup dialog, optional phone number', () => {
  // The submit button is also gated on the recaptcha consent, which the repository's own .env
  // turns on. Pinning the flag keeps these assertions about the phone field and nothing else.
  const recaptchaFlag = process.env.REACT_APP_USE_RECAPTCHA;
  beforeEach(() => {
    delete process.env.REACT_APP_USE_RECAPTCHA;
  });
  afterAll(() => {
    if (recaptchaFlag === undefined) {
      delete process.env.REACT_APP_USE_RECAPTCHA;
    } else {
      process.env.REACT_APP_USE_RECAPTCHA = recaptchaFlag;
    }
  });

  it('lets a participant register after typing and clearing the phone', () => {
    const { baseElement } = renderSignup();
    const root = baseElement as HTMLElement;
    fillTheRequiredFields(root);

    const phone = phoneField();
    fireEvent.change(phone, { target: { value: '3' } });
    // The half-typed number really does block the form: this is the state being recovered from.
    expect(submitButton(root).disabled).toBe(true);
    fireEvent.change(phone, { target: { value: '' } });
    fireEvent.blur(phone);

    expect(screen.queryByText(PHONE_ERROR)).toBeNull();
    expect(submitButton(root).disabled).toBe(false);
  });

  it('lets a participant register when only the prefix was touched', () => {
    const { baseElement } = renderSignup();
    const root = baseElement as HTMLElement;
    fillTheRequiredFields(root);

    fireEvent.change(root.querySelector('select') as HTMLSelectElement, { target: { value: '+44' } });
    expect((root.querySelector('select') as HTMLSelectElement).value).toBe('+44');
    fireEvent.blur(phoneField());

    expect(screen.queryByText(PHONE_ERROR)).toBeNull();
    expect(submitButton(root).disabled).toBe(false);
  });

  it('still rejects a phone number that is too short', () => {
    const { baseElement } = renderSignup();
    const root = baseElement as HTMLElement;
    fillTheRequiredFields(root);

    const phone = phoneField();
    fireEvent.change(phone, { target: { value: '3' } });
    fireEvent.blur(phone);

    expect(screen.getByText(PHONE_ERROR)).toBeTruthy();
    expect(submitButton(root).disabled).toBe(true);
  });

  it('accepts a complete phone number', () => {
    const { baseElement } = renderSignup();
    const root = baseElement as HTMLElement;
    fillTheRequiredFields(root);

    const phone = phoneField();
    fireEvent.change(phone, { target: { value: '3316221419' } });
    fireEvent.blur(phone);

    expect(screen.queryByText(PHONE_ERROR)).toBeNull();
    expect(submitButton(root).disabled).toBe(false);
  });

  it('shows the invalid message and keeps register disabled for a plausible-length but invalid number', () => {
    const { baseElement } = renderSignup();
    const root = baseElement as HTMLElement;
    fillTheRequiredFields(root);

    const phone = phoneField();
    fireEvent.change(phone, { target: { value: '1234567890' } });

    expect(screen.getByText('addPhone.phoneValidation.invalid')).toBeInTheDocument();
    expect(submitButton(root).disabled).toBe(true);
  });

  it('sends no phone number when the participant leaves the field empty', async () => {
    jest.clearAllMocks();
    (signupWithEmailRequest as jest.Mock).mockRejectedValue({ response: { status: 500 } });
    const { baseElement } = renderSignup();
    const root = baseElement as HTMLElement;
    fillTheRequiredFields(root);

    fireEvent.click(submitButton(root));

    await waitFor(() => expect(signupWithEmailRequest).toHaveBeenCalledTimes(1));
    expect(sentSignup()).toEqual(expect.objectContaining({ email: 'partecipante@example.org' }));
    expect(sentSignup()).not.toHaveProperty('phone');
  });

  it('sends no phone number when the participant typed one and cleared it', async () => {
    jest.clearAllMocks();
    (signupWithEmailRequest as jest.Mock).mockRejectedValue({ response: { status: 500 } });
    const { baseElement } = renderSignup();
    const root = baseElement as HTMLElement;
    fillTheRequiredFields(root);

    const phone = phoneField();
    fireEvent.change(phone, { target: { value: '3316221419' } });
    fireEvent.change(phone, { target: { value: '' } });
    fireEvent.blur(phone);
    fireEvent.click(submitButton(root));

    await waitFor(() => expect(signupWithEmailRequest).toHaveBeenCalledTimes(1));
    expect(sentSignup()).not.toHaveProperty('phone');
  });

  it('registers with the E.164 phone number when it was typed with spaces', async () => {
    // An earlier describe block also submits this form; clearing call history (not the
    // useWhatsAppEnabled mock implementation set in the outer beforeEach) keeps this count
    // about this test's own submission only.
    jest.clearAllMocks();
    (signupWithEmailRequest as jest.Mock).mockRejectedValue({ response: { status: 500 } });
    const { baseElement } = renderSignup();
    const root = baseElement as HTMLElement;
    fillTheRequiredFields(root);

    const phone = phoneField();
    fireEvent.change(phone, { target: { value: '331 622 1419' } });

    expect(submitButton(root).disabled).toBe(false);
    fireEvent.click(submitButton(root));

    await waitFor(() => expect(signupWithEmailRequest).toHaveBeenCalledTimes(1));
    expect((signupWithEmailRequest as jest.Mock).mock.calls[0][0]).toEqual(
      expect.objectContaining({ phone: '+393316221419' }),
    );
  });
});

describe('Signup dialog, WhatsApp disabled on the platform', () => {
  const recaptchaFlag = process.env.REACT_APP_USE_RECAPTCHA;
  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.REACT_APP_USE_RECAPTCHA;
    (useWhatsAppEnabled as jest.Mock).mockReturnValue(false);
  });
  afterAll(() => {
    if (recaptchaFlag === undefined) {
      delete process.env.REACT_APP_USE_RECAPTCHA;
    } else {
      process.env.REACT_APP_USE_RECAPTCHA = recaptchaFlag;
    }
  });

  it('does not offer the phone field', () => {
    const { baseElement } = renderSignup();
    expect(
      screen.queryByPlaceholderText('signup.phoneInputPlaceholdersignup.phoneOptionalWithExplanation'),
    ).toBeNull();
    expect((baseElement as HTMLElement).querySelector('select')).toBeNull();
  });

  it('lets a participant register and sends no phone number', async () => {
    (signupWithEmailRequest as jest.Mock).mockRejectedValue({ response: { status: 500 } });
    const { baseElement } = renderSignup();
    const root = baseElement as HTMLElement;
    fillTheRequiredFields(root);

    expect(submitButton(root).disabled).toBe(false);
    fireEvent.click(submitButton(root));

    await waitFor(() => expect(signupWithEmailRequest).toHaveBeenCalledTimes(1));
    expect(sentSignup()).toEqual(expect.objectContaining({ email: 'partecipante@example.org' }));
    // Not even an empty one: a backend without WhatsApp (gateway v1.6.0) refuses the whole
    // signup on the unknown "phone" field, which broke every signup on such a platform.
    expect(sentSignup()).not.toHaveProperty('phone');
  });

  it('drops a number typed while WhatsApp was still on', async () => {
    (useWhatsAppEnabled as jest.Mock).mockReturnValue(true);
    (signupWithEmailRequest as jest.Mock).mockRejectedValue({ response: { status: 500 } });
    const { baseElement, rerenderSignup } = renderSignup();
    const root = baseElement as HTMLElement;
    fillTheRequiredFields(root);
    fireEvent.change(phoneField(), { target: { value: '3316221419' } });
    fireEvent.blur(phoneField());

    // The platform config now says WhatsApp is off: the field goes, and so must its number.
    (useWhatsAppEnabled as jest.Mock).mockReturnValue(false);
    rerenderSignup();
    expect(
      screen.queryByPlaceholderText('signup.phoneInputPlaceholdersignup.phoneOptionalWithExplanation'),
    ).toBeNull();
    fireEvent.click(submitButton(root));

    await waitFor(() => expect(signupWithEmailRequest).toHaveBeenCalledTimes(1));
    expect(sentSignup()).not.toHaveProperty('phone');
  });
});

describe('Signup dialog, WhatsApp enabled on the platform', () => {
  it('offers the phone field', () => {
    renderSignup();
    expect(phoneField()).toBeInTheDocument();
  });
});

// The statement has to be read before the button that sends a code, so it comes first in the
// order the page is read in.
const comesBefore = (first: Element, second: Element) =>
  (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

describe('Signup dialog, WhatsApp opt-in statement', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('states what verifying means right under the phone field', () => {
    renderSignup();
    const statement = screen.getByText('dialogs:whatsAppOptIn.statement');
    expect(comesBefore(phoneField(), statement)).toBe(true);
    expect(comesBefore(statement, document.querySelector('button[type="submit"]') as Element)).toBe(true);
  });

  it('says nothing about WhatsApp when it is off on the platform', () => {
    (useWhatsAppEnabled as jest.Mock).mockReturnValue(false);
    renderSignup();
    expect(screen.queryByText('dialogs:whatsAppOptIn.statement')).toBeNull();
  });
});

describe('Signup dialog, phone rules refused by the backend', () => {
  const recaptchaFlag = process.env.REACT_APP_USE_RECAPTCHA;
  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.REACT_APP_USE_RECAPTCHA;
  });
  afterAll(() => {
    if (recaptchaFlag === undefined) {
      delete process.env.REACT_APP_USE_RECAPTCHA;
    } else {
      process.env.REACT_APP_USE_RECAPTCHA = recaptchaFlag;
    }
  });

  it.each([
    ['phone country not allowed', 'dialogs:signup.errors.phoneCountryNotAllowed'],
    ['phone not mobile', 'dialogs:signup.errors.phoneNotMobile'],
  ])('maps "%s" to its message', async (backendError, message) => {
    (signupWithEmailRequest as jest.Mock).mockRejectedValue({
      response: { status: 400, data: { error: backendError } },
    });
    const { baseElement } = renderSignup();
    const root = baseElement as HTMLElement;
    fillTheRequiredFields(root);
    fireEvent.change(phoneField(), { target: { value: '3316221419' } });
    fireEvent.blur(phoneField());
    fireEvent.click(submitButton(root));
    expect(await screen.findByText(message)).toBeInTheDocument();
  });
});
