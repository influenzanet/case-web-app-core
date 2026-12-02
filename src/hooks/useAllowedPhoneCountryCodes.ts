import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { getAllowedPhoneCountryCodes } from '../utils/platformConfig';
import { RootState } from '../store/rootReducer';

// The country calling codes ("+39") the backend accepts for a phone number on this instance,
// read from the same platform config as useWhatsAppEnabled. Empty means every country, which is
// also the value until the config is known: the backend refuses the other countries anyway.
export const useAllowedPhoneCountryCodes = (): string[] => {
  const instanceId = useSelector((state: RootState) => state.config.instanceId);
  // Same wait as useWhatsAppEnabled: the store holds a placeholder until the app sets its id.
  const instanceIdSet = useSelector((state: RootState) => state.config.instanceIdSet === true);
  const [codes, setCodes] = useState<string[]>([]);

  useEffect(() => {
    setCodes([]);
    if (!instanceIdSet) {
      return;
    }
    let mounted = true;
    getAllowedPhoneCountryCodes(instanceId).then((value) => {
      if (mounted) {
        setCodes(value);
      }
    });
    return () => {
      mounted = false;
    };
  }, [instanceId, instanceIdSet]);

  return codes;
};
