import { describe, expect, it } from '@jest/globals';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdatePlayerDto } from './update-player.dto.js';

// Same steps as the global ValidationPipe: transform, then validate
const errorsOf = async <T extends object>(dto: new () => T, body: object) => {
  const errors = await validate(plainToInstance(dto, body));
  return errors.flatMap((e) => Object.values(e.constraints ?? {}));
};

describe('UpdatePlayerDto', () => {
  it('accepts an empty update and null to unlink the account', async () => {
    expect(await errorsOf(UpdatePlayerDto, {})).toEqual([]);
    expect(await errorsOf(UpdatePlayerDto, { userId: null })).toEqual([]);
  });

  it('measures the handle after trimming', async () => {
    expect(await errorsOf(UpdatePlayerDto, { handle: '  a  ' })).toEqual([
      'handle must be between 2 and 32 characters',
    ]);
  });

  it('rejects a malformed userId', async () => {
    expect(await errorsOf(UpdatePlayerDto, { userId: '12' })).toEqual([
      'userId must be a valid UUID or null',
    ]);
  });
});
