/**
 * Identidad del dispositivo.
 *
 * El `deviceId` es un UUID v4 aleatorio guardado en el dispositivo: nunca se usa un
 * identificador del hardware. El nombre es una etiqueta que edita el trabajador en
 * Ajustes.
 */
import { uuidV4 } from "./id";
import { readDeviceSetting, writeDeviceSetting } from "./offline/idb";

export type DeviceProfile = { deviceId: string; deviceName: string };

const DEVICE_ID_KEY = "device-id";
const DEVICE_NAME_KEY = "device-name";
const DEFAULT_DEVICE_NAME = "Mi teléfono";

/** Carga el perfil del dispositivo y lo crea la primera vez. */
export async function loadDeviceProfile(): Promise<DeviceProfile> {
  const storedId = await readDeviceSetting<string>(DEVICE_ID_KEY);
  const deviceId = storedId ?? uuidV4();
  if (!storedId) await writeDeviceSetting(DEVICE_ID_KEY, deviceId);
  const storedName = await readDeviceSetting<string>(DEVICE_NAME_KEY);
  return { deviceId, deviceName: storedName ?? DEFAULT_DEVICE_NAME };
}

/** Guarda el nombre del dispositivo. */
export async function saveDeviceName(name: string): Promise<DeviceProfile> {
  const profile = await loadDeviceProfile();
  const deviceName = name.trim() || DEFAULT_DEVICE_NAME;
  await writeDeviceSetting(DEVICE_NAME_KEY, deviceName);
  return { deviceId: profile.deviceId, deviceName };
}
