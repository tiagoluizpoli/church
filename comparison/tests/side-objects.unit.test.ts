import { describe, expect, it } from 'bun:test';
import { sourceUrls } from '@/side-objects';

describe('seeded object sources', () => {
  it("looks in every other machine's bucket of the same side", () => {
    expect(
      sourceUrls({
        storage: {
          endpoint: 'https://storage.example',
          bucket: 'church-homelab-branch',
          accessKeyId: 'id',
          secretAccessKey: 'secret',
          publicUrl: 'https://storage.example/church-homelab-branch',
        },
        side: 'branch',
        key: 'public/churches/c/logo/abc.png',
        hosts: ['pc', 'laptop', 'homelab'],
      }),
    ).toEqual([
      'https://storage.example/church-pc-branch/public/churches/c/logo/abc.png',
      'https://storage.example/church-laptop-branch/public/churches/c/logo/abc.png',
    ]);
  });
});
