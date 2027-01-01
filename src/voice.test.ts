import { describe, expect, it } from 'vitest';
import { cleanVoiceTranscript } from './voice';

describe('cleanVoiceTranscript', () => {
  it('trims and collapses whitespace from speech results', () => {
    expect(cleanVoiceTranscript('  Plan   my   day\\n and edit videos  ')).toBe('Plan my day and edit videos');
  });
  it('returns an empty string for whitespace-only results', () => {
    expect(cleanVoiceTranscript('  \\n  ')).toBe('');
  });
});
