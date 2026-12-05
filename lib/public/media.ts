/**
 * Photography for the public website.
 *
 * Every file lives in /public/site and is licensed for free commercial use
 * under the Pexels License (see public/site/CREDITS.md). They are stand-ins:
 * when the hospital supplies its own portraits and building photography,
 * drop the files in with the same names (or edit the maps below) — no
 * component changes are needed. A doctor without a portrait falls back to a
 * typographic monogram, so a new consultant never shows a broken image.
 */

/** Portrait files keyed by the doctor's name without the "Dr." prefix. */
const DOCTOR_PORTRAITS: Record<string, string> = {
  "ananya-rao": "/site/doctors/ananya-rao.jpg",
  "arjun-khanna": "/site/doctors/arjun-khanna.jpg",
  "kabir-menon": "/site/doctors/kabir-menon.jpg",
  "nidhi-kapoor": "/site/doctors/nidhi-kapoor.jpg",
  "rahul-bhatia": "/site/doctors/rahul-bhatia.jpg",
  "sana-qureshi": "/site/doctors/sana-qureshi.jpg",
}

export function doctorSlug(name: string) {
  return name
    .replace(/^Dr\.?\s*/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
}

export function doctorPortrait(name: string): string | null {
  return DOCTOR_PORTRAITS[doctorSlug(name)] ?? null
}

/** Department photography keyed by department code. */
export const DEPARTMENT_PHOTOS: Record<string, { src: string; alt: string }> = {
  SURG: { src: "/site/places/surgery.jpg", alt: "Two surgeons operating under theatre lights" },
  PAED: { src: "/site/places/paediatrics.jpg", alt: "A paediatrician listening to a young girl's chest" },
  EMER: { src: "/site/places/emergency.jpg", alt: "The illuminated emergency entrance at night" },
  LAB: { src: "/site/places/laboratory.jpg", alt: "A laboratory scientist preparing a sample" },
  CARD: { src: "/site/places/ward.jpg", alt: "A clinician with a patient in a monitored bed" },
  ICU: { src: "/site/places/corridor.jpg", alt: "Two nurses talking in a ward corridor" },
  GENMED: { src: "/site/places/waiting.jpg", alt: "Patients waiting outside an outpatient clinic" },
}

export const SITE_PHOTOS = {
  building: { src: "/site/places/building.jpg", alt: "The hospital building at dusk" },
  corridor: { src: "/site/places/corridor.jpg", alt: "Two nurses talking in a ward corridor" },
  waiting: { src: "/site/places/waiting.jpg", alt: "Patients waiting outside an outpatient clinic" },
  emergency: { src: "/site/places/emergency.jpg", alt: "The illuminated emergency entrance at night" },
  ward: { src: "/site/places/ward.jpg", alt: "A patient resting in a monitored inpatient bed" },
} as const
