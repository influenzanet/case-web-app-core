/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';

import { useAllowedPhoneCountryCodes } from '../../src/hooks/useAllowedPhoneCountryCodes';
import { getAllowedPhoneCountryCodes } from '../../src/utils/platformConfig';
import { createTestStore } from '../components/testUtils';

jest.mock('../../src/utils/platformConfig', () => ({
  getAllowedPhoneCountryCodes: jest.fn(),
}));

const Probe: React.FC = () => <span data-testid="codes">{useAllowedPhoneCountryCodes().join(',') || 'any'}</span>;

const renderProbe = (instanceIdSet: boolean) =>
  render(
    <Provider store={createTestStore({ config: { instanceId: 'italy', instanceIdSet, languages: [], avatars: [] } })}>
      <Probe />
    </Provider>,
  );

describe('useAllowedPhoneCountryCodes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns the codes of the instance once they are read', async () => {
    (getAllowedPhoneCountryCodes as jest.Mock).mockResolvedValue(['+39']);
    renderProbe(true);
    expect(screen.getByTestId('codes').textContent).toBe('any');
    await waitFor(() => expect(screen.getByTestId('codes').textContent).toBe('+39'));
    expect(getAllowedPhoneCountryCodes).toHaveBeenCalledWith('italy');
  });

  it('does not ask before the app has set its instance id', () => {
    renderProbe(false);
    expect(screen.getByTestId('codes').textContent).toBe('any');
    expect(getAllowedPhoneCountryCodes).not.toHaveBeenCalled();
  });
});
