-- Two-factor sign-in (TOTP + recovery codes)
ALTER TABLE `User`
  MODIFY `twoFactorSecret` TEXT NULL,
  ADD COLUMN `twoFactorEnabledAt` DATETIME(3) NULL,
  ADD COLUMN `twoFactorLastStep` INTEGER NULL,
  ADD COLUMN `twoFactorRecoveryCodes` TEXT NULL;
