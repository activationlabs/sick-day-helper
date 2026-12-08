import { describe, expect, it } from 'vitest';
import { feedbackEndpoint } from './feedback';

describe('feedbackEndpoint', () => {
  it('posts to an Apps Script web app at its /exec address', () => {
    expect(feedbackEndpoint('https://script.google.com/macros/s/AKfy/exec')).toBe('https://script.google.com/macros/s/AKfy/exec');
  });
  it('posts to the Worker at /feedback', () => {
    expect(feedbackEndpoint('https://sickday-feedback.activationlabs.au')).toBe('https://sickday-feedback.activationlabs.au/feedback');
  });
});
