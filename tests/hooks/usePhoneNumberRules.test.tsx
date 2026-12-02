/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';

import { usePhoneNumberRules } from '../../src/hooks/usePhoneNumberRules';
import { getPhoneNumberRules } from '../../src/utils/platformConfig';
import { createTestStore } from '../components/testUtils';

jest.mock('../../src/utils/platformConfig', () => ({
  getPhoneNumberRules: jest.fn(),
}));

const Probe: React.FC = () => {
  const rules = usePhoneNumberRules();
  return (
    <span data-testid="rules">
      {(rules.allowedCountryCodes.join(',') || 'any') + (rules.mobileOnly ? ' mobile' : ' all-types')}
    </span>
  );
};

const renderProbe = (instanceIdSet: boolean) =>
  render(
    <Provider store={createTestStore({ config: { instanceId: 'italy', instanceIdSet, languages: [], avatars: [] } })}>
      <Probe />
    </Provider>,
  );

describe('usePhoneNumberRules', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns the rules of the instance once they are read', async () => {
    (getPhoneNumberRules as jest.Mock).mockResolvedValue({ allowedCountryCodes: ['+39'], mobileOnly: true });
    renderProbe(true);
    expect(screen.getByTestId('rules').textContent).toBe('any all-types');
    await waitFor(() => expect(screen.getByTestId('rules').textContent).toBe('+39 mobile'));
    expect(getPhoneNumberRules).toHaveBeenCalledWith('italy');
  });

  it('does not ask before the app has set its instance id', () => {
    renderProbe(false);
    expect(screen.getByTestId('rules').textContent).toBe('any all-types');
    expect(getPhoneNumberRules).not.toHaveBeenCalled();
  });
});
