import type { User } from "@prisma/client";
import type { UserDto, UserSettings } from "@fitcheck/shared";

export function toSettings(user: User): UserSettings {
  return {
    workMinutes: user.workMinutes,
    breakMinutes: user.breakMinutes,
    slouchThresholdCm: user.slouchThresholdCm,
    slouchDurationSec: user.slouchDurationSec,
    presenceMaxCm: user.presenceMaxCm,
    idleTimeoutSec: user.idleTimeoutSec,
    cameraConsent: user.cameraConsent,
    notificationsEnabled: user.notificationsEnabled,
    alertCooldownSec: user.alertCooldownSec,
    weeklyEmail: user.weeklyEmail,
    tzOffsetMinutes: user.tzOffsetMinutes
  };
}

export function toUserDto(user: User): UserDto {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    teamId: user.teamId,
    createdAt: user.createdAt.toISOString(),
    settings: toSettings(user)
  };
}
