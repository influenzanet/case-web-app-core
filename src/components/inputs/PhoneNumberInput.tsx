import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TextField, SelectField } from '@influenzanet/case-web-ui';
import COUNTRY_CODES from '../../configs/countryCodes.json';
import {
  composePhoneNumber,
  parseInternationalPhoneNumber,
  sanitizePhoneNumberInput,
} from '../../utils/phoneNumberParsing';
import { isMobilePhoneNumber, validatePhoneNumber } from '../../utils/phoneNumberValidation';

interface PhoneNumberInputProps {
  value: string;
  onChange: (fullPhoneNumber: string, isValid: boolean) => void;
  label?: string;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  error?: string;
  onBlur?: () => void;
  // Country calling codes ("+39") the backend accepts: only these are offered, and a number of
  // another country is not valid. Missing or empty: every country of the countryCodes config.
  allowedCountryCodes?: readonly string[];
  // Only mobile numbers are valid (the backend refuses the other types).
  mobileOnly?: boolean;
}

const PREFERRED_DEFAULT_CODE = '+39';

const PhoneNumberInput: React.FC<PhoneNumberInputProps> = ({
  value,
  onChange,
  label,
  placeholder,
  className,
  autoFocus,
  disabled,
  error,
  onBlur,
  allowedCountryCodes,
  mobileOnly = false,
}) => {
  const { t } = useTranslation(['dialogs']);

  // The prefixes offered: every known country, or the allowed ones in the order given (a code
  // missing from the config is still offered, labelled with the code alone).
  const restricted = allowedCountryCodes !== undefined && allowedCountryCodes.length > 0;
  const allowedKey = restricted ? allowedCountryCodes.join(',') : '';
  const offered = useMemo(
    () =>
      allowedKey === ''
        ? COUNTRY_CODES
        : allowedKey.split(',').map(
            (code) => COUNTRY_CODES.find((country) => country.code === code) ?? { code, country: '', name: code },
          ),
    [allowedKey],
  );
  const offeredCodes = useMemo(() => offered.map((country) => country.code), [offered]);
  const defaultCode = offeredCodes.includes(PREFERRED_DEFAULT_CODE) ? PREFERRED_DEFAULT_CODE : offeredCodes[0];

  // Country calling codes are prefix-free, so an E.164 number starts with exactly one of them.
  const countryAllowed = (e164: string): boolean =>
    !restricted || offeredCodes.some((code) => e164.startsWith(code));
  const typeAllowed = (e164: string): boolean => !mobileOnly || isMobilePhoneNumber(e164);

  // Extract country code and number from the full value
  const [countryCode, setCountryCode] = useState(() => {
    const matchingCode = offered.find(country => value.startsWith(country.code));
    return matchingCode?.code || defaultCode;
  });

  const [phoneNumber, setPhoneNumber] = useState(() => {
    const matchingCode = offered.find(country => value.startsWith(country.code));
    return matchingCode ? value.substring(matchingCode.code.length) : value;
  });

  const [touched, setTouched] = useState(false);

  // The number reported to the caller is the E.164 form once it validates, so only a number the
  // server would also accept ever reaches the request; otherwise the raw composed value is kept,
  // exactly as before this validation existed.
  const emitChange = (code: string, number: string) => {
    const composed = composePhoneNumber(code, number);
    const validation = validatePhoneNumber(composed);
    const isValid =
      validation.status === 'valid' && countryAllowed(validation.e164) && typeAllowed(validation.e164);
    onChange(validation.status === 'valid' ? validation.e164 : composed, isValid);
  };

  // The allowed codes may arrive after the field is shown: a selected prefix that is no longer
  // offered is replaced by the default one, and the caller learns the number it now makes.
  useEffect(() => {
    if (!offeredCodes.includes(countryCode)) {
      setCountryCode(defaultCode);
      if (phoneNumber !== '') {
        emitChange(defaultCode, phoneNumber);
      }
    }
    // Only a change of the offered prefixes calls for this; the other values are read as they are.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offeredCodes]);

  const handleCountryCodeChange = (newCode: string) => {
    setCountryCode(newCode);
    emitChange(newCode, phoneNumber);
  };

  const handlePhoneNumberChange = (newNumber: string) => {
    // A number pasted or autofilled with its own prefix is split again, instead of being prefixed
    // a second time with the selected country code.
    const parsed = parseInternationalPhoneNumber(newNumber, offeredCodes);
    if (parsed) {
      setCountryCode(parsed.countryCode);
      setPhoneNumber(parsed.localNumber);
      emitChange(parsed.countryCode, parsed.localNumber);
      return;
    }
    const cleanNumber = sanitizePhoneNumberInput(newNumber);
    setPhoneNumber(cleanNumber);
    emitChange(countryCode, cleanNumber);
  };

  const handleBlur = () => {
    // The parent's own onBlur keeps firing, so a too-short message only ever becomes an addition
    // on top of what it already does.
    setTouched(true);
    onBlur?.();
  };

  // A too-short number is only a draft still being typed, so it is not shown as an error until the
  // field is left; a too-long number cannot be fixed by typing more, so it is shown at once.
  const validation = validatePhoneNumber(composePhoneNumber(countryCode, phoneNumber));
  const validationMessage = (): string | undefined => {
    switch (validation.status) {
      case 'tooShort':
        return touched
          ? t('addPhone.phoneValidation.tooShort', 'The number is too short')
          : undefined;
      case 'tooLong':
        return t('addPhone.phoneValidation.tooLong', 'The number is too long');
      case 'invalid':
        // Before the field is left, a number that could still become valid by typing more
        // digits (e.g. an Italian mobile with only 6 digits so far) is not flagged yet, so a
        // normal entry does not flash "invalid" on every keystroke on its way to being complete.
        // This can only ever delay the message to blur, never hide a number that truly is wrong.
        return touched || !validation.canBecomeValid
          ? t(
              'addPhone.phoneValidation.invalid',
              'This is not a valid number for the selected country',
            )
          : undefined;
      case 'valid':
        // A number of another country, or of another type, cannot be fixed by typing more, so it
        // is shown at once; the country first, as the backend answers.
        if (!countryAllowed(validation.e164)) {
          return t(
            'addPhone.phoneValidation.countryNotAllowed',
            'Numbers from this country are not accepted',
          );
        }
        return typeAllowed(validation.e164)
          ? undefined
          : t('addPhone.phoneValidation.notMobile', 'Only mobile numbers are accepted');
      default:
        return undefined;
    }
  };

  const message = error || validationMessage();

  return (
    <div className={className}>
      {label && (
        <label className="form-label mb-1">
          {label}
        </label>
      )}
      <div className="d-flex">
        <SelectField
          className="me-2"
          style={{ width: '120px', flexShrink: 0 }}
          value={countryCode}
          onChange={(event) => handleCountryCodeChange(event.target.value)}
          disabled={disabled}
          values={offered.map((country) => ({
            code: country.code,
            label: country.country ? `${country.code} ${country.country}` : country.code
          }))}
        />

        <TextField
          type="text"
          placeholder={placeholder || t('addPhone.phoneInputPlaceholder')}
          value={phoneNumber}
          autoFocus={autoFocus}
          autoComplete="tel"
          disabled={disabled}
          className="flex-grow-1"
          onChange={(event) => handlePhoneNumberChange(event.target.value)}
          onBlur={handleBlur}
          style={{ marginBottom: 0 }}
        />
      </div>

      <small className="text-muted mt-1 d-block">
        {t('addPhone.completeNumber')}: {composePhoneNumber(countryCode, phoneNumber) || countryCode}
      </small>

      {message && (
        <div className="text-danger mt-1 small">
          {message}
        </div>
      )}
    </div>
  );
};

export default PhoneNumberInput;
