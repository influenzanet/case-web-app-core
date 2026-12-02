import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { getPhoneNumberRules, PhoneNumberRules } from '../utils/platformConfig';
import { RootState } from '../store/rootReducer';

// No rule until the platform config is known: the backend refuses what it does not accept anyway.
const NO_RULES: PhoneNumberRules = { allowedCountryCodes: [], mobileOnly: false };

// The rules the backend applies to a phone number on this instance (allowed country codes, mobile
// numbers only), read from the same platform config as useWhatsAppEnabled.
export const usePhoneNumberRules = (): PhoneNumberRules => {
  const instanceId = useSelector((state: RootState) => state.config.instanceId);
  // Same wait as useWhatsAppEnabled: the store holds a placeholder until the app sets its id.
  const instanceIdSet = useSelector((state: RootState) => state.config.instanceIdSet === true);
  const [rules, setRules] = useState<PhoneNumberRules>(NO_RULES);

  useEffect(() => {
    setRules(NO_RULES);
    if (!instanceIdSet) {
      return;
    }
    let mounted = true;
    getPhoneNumberRules(instanceId).then((value) => {
      if (mounted) {
        setRules(value);
      }
    });
    return () => {
      mounted = false;
    };
  }, [instanceId, instanceIdSet]);

  return rules;
};
