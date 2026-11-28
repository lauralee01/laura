import { PasswordService } from './password.service';

describe('PasswordService', () => {
  const service = new PasswordService();

  it('hashes without storing the plain password', async () => {
    const hash = await service.hashPassword('correct horse');

    expect(hash.startsWith('scrypt$16384$8$1$')).toBe(true);
    expect(hash).not.toContain('correct horse');
  });

  it('uses a fresh salt, so the same password gives different hashes', async () => {
    const a = await service.hashPassword('same-password');
    const b = await service.hashPassword('same-password');

    expect(a).not.toBe(b);
  });

  it('verifies the right password and rejects the wrong one', async () => {
    const hash = await service.hashPassword('correct horse');

    await expect(service.verifyPassword('correct horse', hash)).resolves.toBe(
      true,
    );
    await expect(service.verifyPassword('Correct horse', hash)).resolves.toBe(
      false,
    );
  });

  it('returns false for a missing or malformed stored hash', async () => {
    await expect(service.verifyPassword('x', null)).resolves.toBe(false);
    await expect(service.verifyPassword('x', '')).resolves.toBe(false);
    await expect(service.verifyPassword('x', 'plain-text')).resolves.toBe(
      false,
    );
    await expect(service.verifyPassword('x', 'md5$1$2$3$aa$bb')).resolves.toBe(
      false,
    );
    await expect(
      service.verifyPassword('x', 'scrypt$x$8$1$aa$bb'),
    ).resolves.toBe(false);
  });

  it('enforces the length rules without trimming', () => {
    expect(service.isAcceptablePassword('1234567')).toBe(false);
    expect(service.isAcceptablePassword('12345678')).toBe(true);
    expect(service.isAcceptablePassword('a'.repeat(128))).toBe(true);
    expect(service.isAcceptablePassword('a'.repeat(129))).toBe(false);
    expect(service.isAcceptablePassword('        ')).toBe(true);
  });
});
