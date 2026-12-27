import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import MediaControls from './components/MediaControls.jsx';
import { SettingsProvider } from './hooks/useSettings.jsx';
import { getPlayback, itemOf, play, positionOf, resetPlayback } from './features/apps/playback.js';

afterEach(() => act(() => resetPlayback()));

const position = () => positionOf(getPlayback(), 'music', getPlayback().music.id);
const level = (slider) => Number(slider.getAttribute('aria-valuenow'));

describe('the notification centre player', () => {
  it('renders while something plays, and its sliders take the keyboard', () => {
    act(() => play('music'));
    render(<SettingsProvider><MediaControls /></SettingsProvider>);

    const seek = screen.getByRole('slider', { name: 'Seek' });
    const start = position();
    fireEvent.keyDown(seek, { key: 'ArrowRight' });
    expect(position()).toBe(start + 5);
    fireEvent.keyDown(seek, { key: 'End' });
    expect(position()).toBe(itemOf('music', getPlayback().music.id).duration);

    const volume = screen.getByRole('slider', { name: 'Media volume' });
    const before = level(volume);
    fireEvent.keyDown(volume, { key: 'ArrowLeft' });
    expect(level(volume)).toBe(before - 5);
    fireEvent.keyDown(volume, { key: 'Home' });
    expect(level(volume)).toBe(0);
  });
});
