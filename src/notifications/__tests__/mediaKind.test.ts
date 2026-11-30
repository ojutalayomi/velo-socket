import assert from 'node:assert/strict';
import { test } from 'node:test';

import { mediaKindField, mediaKindOf } from '../../lib/mediaKind.js';
import { withoutAuthor } from '../../lib/postAuthor.js';

test('a picture first is an image, whatever follows', () => {
  for (const url of [
    'https://post-s.s3.amazonaws.com/2026/1/2/u/a-1.jpg',
    'https://post-s.s3.amazonaws.com/a.PNG',
    'https://post-s.s3.amazonaws.com/a.webp?X-Amz=1',
    'https://images.unsplash.com/photo-123',
  ]) {
    assert.equal(mediaKindOf([url, 'https://x/y.mp4']), 'image', url);
  }
});

test('anything that is not a picture counts as video, as the explore tab always treated it', () => {
  for (const url of ['https://post-s.s3.amazonaws.com/a.mp4', 'https://x/clip.webm', 'https://x/voice.mp3', 'https://x/noextension']) {
    assert.equal(mediaKindOf([url]), 'video', url);
  }
});

test('the first link decides, not the rest', () => {
  assert.equal(mediaKindOf(['https://x/a.mp4', 'https://x/b.jpg']), 'video');
});

test('no media has no kind, and is stored as "none" so it is never mistaken for an untagged old post', () => {
  assert.equal(mediaKindOf([]), undefined);
  assert.equal(mediaKindOf(undefined), undefined);
  assert.equal(mediaKindOf(['']), undefined);
  assert.deepEqual(mediaKindField([]), { MediaKind: 'none' });
  assert.deepEqual(mediaKindField(undefined), { MediaKind: 'none' });
  assert.deepEqual(mediaKindField(['https://x/a.jpg']), { MediaKind: 'image' });
});

test('the stored field survives the author being stripped before the insert', () => {
  const stored = withoutAuthor({ UserId: 'u', Image: ['https://x/a.mp4'], ...mediaKindField(['https://x/a.mp4']), NameOfPoster: 'n' } as never) as Record<string, unknown>;
  assert.equal(stored.MediaKind, 'video');
});
