import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import * as flagsmithClient from './lib/flagsmithClient';

vi.mock('./lib/flagsmithClient', () => ({
  initFlagsmith: vi.fn(),
  switchToNewRandomUser: vi.fn(),
  trackSplitCopied: vi.fn().mockResolvedValue(undefined),
  trackModeToggled: vi.fn().mockResolvedValue(undefined),
  getTelemetryLog: vi.fn().mockReturnValue([]),
  subscribeTelemetryLog: vi.fn().mockReturnValue(() => {}),
  variantToSplitMode: (variant: string) => (variant === 'fair_first' ? 'fair' : 'equal'),
}));

describe('App Flagsmith experiment behavior', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
    });
  });

  it('renders Equal Split initially when assigned equal_first', async () => {
    vi.mocked(flagsmithClient.initFlagsmith).mockResolvedValue({
      identity: 'user_1111',
      variant: 'equal_first',
      inExperiment: true,
      connected: true,
      apiUrl: 'http://localhost:8000/api/v1/',
      errorMessage: null,
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('assigned-variant')).toHaveTextContent('variant: equal_first');
    });
    expect(screen.getByRole('heading', { name: 'Equal Split' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Wait — split alcohol separately\?/i })).toBeInTheDocument();
  });

  it('renders Fair Split initially when assigned fair_first and tracks copy + toggle', async () => {
    vi.mocked(flagsmithClient.initFlagsmith).mockResolvedValue({
      identity: 'user_2222',
      variant: 'fair_first',
      inExperiment: true,
      connected: true,
      apiUrl: 'http://localhost:8000/api/v1/',
      errorMessage: null,
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('assigned-variant')).toHaveTextContent('variant: fair_first');
    });
    expect(screen.getByRole('heading', { name: 'Fair Split' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Copy Split for WhatsApp/i }));
    await waitFor(() => {
      expect(flagsmithClient.trackSplitCopied).toHaveBeenCalledWith(
        'user_2222',
        'fair',
        'fair_first',
      );
    });
    expect(navigator.clipboard.writeText).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Just split equally/i }));
    await waitFor(() => {
      expect(flagsmithClient.trackModeToggled).toHaveBeenCalledWith(
        'user_2222',
        'fair',
        'equal',
        'fair_first',
      );
    });
    expect(screen.getByRole('heading', { name: 'Equal Split' })).toBeInTheDocument();
  });

  it('switches variants when New Random User is clicked', async () => {
    vi.mocked(flagsmithClient.initFlagsmith).mockResolvedValue({
      identity: 'user_3333',
      variant: 'equal_first',
      inExperiment: true,
      connected: true,
      apiUrl: 'http://localhost:8000/api/v1/',
      errorMessage: null,
    });
    vi.mocked(flagsmithClient.switchToNewRandomUser).mockResolvedValue({
      identity: 'user_4444',
      variant: 'fair_first',
      inExperiment: true,
      connected: true,
      apiUrl: 'http://localhost:8000/api/v1/',
      errorMessage: null,
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('assigned-variant')).toHaveTextContent('variant: equal_first');
    });

    fireEvent.click(screen.getByRole('button', { name: /New Random User/i }));

    await waitFor(() => {
      expect(screen.getByTestId('assigned-variant')).toHaveTextContent('variant: fair_first');
    });
    expect(screen.getByRole('heading', { name: 'Fair Split' })).toBeInTheDocument();
  });
});
