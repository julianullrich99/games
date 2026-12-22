import { describe, expect, it } from 'vitest';
import { AVATARS, MAX_SELFIE_BYTES, SELFIE_DATA, avatarArt, isAvatar, isSelfie } from '@games/shared';
import { RoomManager } from './rooms';
import { readSelfie } from './selfies';

/** The parts of a JPEG that get checked: start, frame header with the size, some data, end */
function jpeg(width = 320, height = 320, bytes = 2000): string {
  const head = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0]);
  return SELFIE_DATA + Buffer.concat([head, Buffer.alloc(bytes), Buffer.from([0xff, 0xd9])]).toString('base64');
}

const manager = () => new RoomManager({ games: new Map(), outbox: { changed: () => {}, cue: () => {}, closed: () => {}, log: () => {} } as never });

describe('selfies', () => {
  it('takes a small JPEG and nothing else', () => {
    expect(readSelfie(jpeg())).toMatchObject({ id: expect.stringMatching(/^[a-f0-9]{24}$/) });
    expect(readSelfie(jpeg(2000, 320))).toBeNull();
    expect(readSelfie(jpeg(320, 320, MAX_SELFIE_BYTES))).toBeNull();
    expect(readSelfie(SELFIE_DATA + Buffer.from('<svg onload=alert(1)>'.repeat(20)).toString('base64'))).toBeNull();
    expect(readSelfie(`data:image/svg+xml;base64,${Buffer.alloc(300).toString('base64')}`)).toBeNull();
    expect(readSelfie(SELFIE_DATA + '"><script>')).toBeNull();
    expect(readSelfie({})).toBeNull();
  });

  it('belongs to its player: random id, served by id, not in the room info', () => {
    const rooms = manager();
    const made = rooms.create('token-token-token-1', 'Anna');
    if (!made.ok) throw new Error(made.code);
    const picture = jpeg();
    expect(rooms.setSelfie(made.code, made.playerId, picture)).toEqual({ ok: true });
    const avatar = rooms.info(made.code, 0)!.players[0].avatar;
    expect(isSelfie(avatar)).toBe(true);
    expect(isAvatar(avatar)).toBe(false);
    expect(avatarArt(avatar)).toBe(`/api/selfies/${avatar.slice(7)}`);
    expect(rooms.selfie(avatar.slice(7))!.toString('base64')).toBe(picture.slice(SELFIE_DATA.length));
    expect(JSON.stringify(rooms.info(made.code, 0))).not.toContain(picture.slice(40, 120));

    // A client can't claim somebody else's picture
    expect(rooms.setAvatar(made.code, made.playerId, avatar)).toMatchObject({ ok: false });

    // It survives a restart ...
    const after = manager();
    after.restore(structuredClone(rooms.snapshot()));
    expect(after.info(made.code, 0)!.players[0].avatar).toBe(avatar);
    expect(after.selfie(avatar.slice(7))).not.toBeNull();
    after.stopAll();

    // ... and is gone once another avatar is picked
    rooms.setAvatar(made.code, made.playerId, AVATARS[3]);
    expect(rooms.selfie(avatar.slice(7))).toBeNull();
    rooms.stopAll();
  });
});
