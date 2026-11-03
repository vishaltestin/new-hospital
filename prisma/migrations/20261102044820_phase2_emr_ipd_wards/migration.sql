-- CreateTable
CREATE TABLE `Ward` (
    `id` VARCHAR(191) NOT NULL,
    `facilityId` VARCHAR(191) NOT NULL,
    `departmentId` VARCHAR(191) NULL,
    `code` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `type` ENUM('GENERAL', 'SEMI_PRIVATE', 'PRIVATE', 'DELUXE', 'ICU', 'HDU', 'ISOLATION', 'MATERNITY', 'PEDIATRIC', 'DAYCARE', 'EMERGENCY') NOT NULL DEFAULT 'GENERAL',
    `floor` VARCHAR(191) NULL,
    `phone` VARCHAR(191) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Ward_facilityId_type_idx`(`facilityId`, `type`),
    UNIQUE INDEX `Ward_facilityId_code_key`(`facilityId`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Bed` (
    `id` VARCHAR(191) NOT NULL,
    `wardId` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `roomNo` VARCHAR(191) NULL,
    `status` ENUM('AVAILABLE', 'OCCUPIED', 'RESERVED', 'CLEANING', 'BLOCKED') NOT NULL DEFAULT 'AVAILABLE',
    `dailyRate` DECIMAL(10, 2) NOT NULL DEFAULT 0,
    `notes` VARCHAR(191) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Bed_wardId_status_idx`(`wardId`, `status`),
    INDEX `Bed_status_idx`(`status`),
    UNIQUE INDEX `Bed_wardId_code_key`(`wardId`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `BedAssignment` (
    `id` VARCHAR(191) NOT NULL,
    `bedId` VARCHAR(191) NOT NULL,
    `admissionId` VARCHAR(191) NOT NULL,
    `patientId` VARCHAR(191) NOT NULL,
    `startedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `endedAt` DATETIME(3) NULL,
    `reason` VARCHAR(191) NULL,
    `assignedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `BedAssignment_bedId_endedAt_idx`(`bedId`, `endedAt`),
    INDEX `BedAssignment_admissionId_idx`(`admissionId`),
    INDEX `BedAssignment_patientId_startedAt_idx`(`patientId`, `startedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Admission` (
    `id` VARCHAR(191) NOT NULL,
    `admissionNo` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `facilityId` VARCHAR(191) NOT NULL,
    `patientId` VARCHAR(191) NOT NULL,
    `departmentId` VARCHAR(191) NULL,
    `wardId` VARCHAR(191) NULL,
    `bedId` VARCHAR(191) NULL,
    `admittingDoctorId` VARCHAR(191) NULL,
    `type` ENUM('ELECTIVE', 'EMERGENCY', 'DAYCARE', 'TRANSFER_IN') NOT NULL DEFAULT 'ELECTIVE',
    `status` ENUM('ADMITTED', 'DISCHARGED', 'CANCELLED') NOT NULL DEFAULT 'ADMITTED',
    `admittedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `dischargedAt` DATETIME(3) NULL,
    `expectedStayDays` INTEGER NULL,
    `reason` VARCHAR(191) NULL,
    `notes` TEXT NULL,
    `depositAmount` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `dischargeType` ENUM('ROUTINE', 'LAMA', 'TRANSFER_OUT', 'DEATH', 'ABSCONDED') NULL,
    `dischargeSummary` TEXT NULL,
    `followUpDate` DATETIME(3) NULL,
    `dischargedById` VARCHAR(191) NULL,
    `createdById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Admission_admissionNo_key`(`admissionNo`),
    INDEX `Admission_facilityId_status_idx`(`facilityId`, `status`),
    INDEX `Admission_patientId_admittedAt_idx`(`patientId`, `admittedAt`),
    INDEX `Admission_bedId_idx`(`bedId`),
    INDEX `Admission_wardId_idx`(`wardId`),
    INDEX `Admission_dischargedAt_idx`(`dischargedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Encounter` (
    `id` VARCHAR(191) NOT NULL,
    `encounterNo` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `facilityId` VARCHAR(191) NOT NULL,
    `patientId` VARCHAR(191) NOT NULL,
    `doctorProfileId` VARCHAR(191) NULL,
    `departmentId` VARCHAR(191) NULL,
    `appointmentId` VARCHAR(191) NULL,
    `admissionId` VARCHAR(191) NULL,
    `type` ENUM('OPD', 'IPD', 'EMERGENCY', 'TELE') NOT NULL DEFAULT 'OPD',
    `status` ENUM('PLANNED', 'IN_PROGRESS', 'CLOSED', 'CANCELLED') NOT NULL DEFAULT 'IN_PROGRESS',
    `chiefComplaint` VARCHAR(191) NULL,
    `startedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `closedAt` DATETIME(3) NULL,
    `createdById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Encounter_encounterNo_key`(`encounterNo`),
    UNIQUE INDEX `Encounter_appointmentId_key`(`appointmentId`),
    INDEX `Encounter_patientId_startedAt_idx`(`patientId`, `startedAt`),
    INDEX `Encounter_facilityId_status_idx`(`facilityId`, `status`),
    INDEX `Encounter_admissionId_idx`(`admissionId`),
    INDEX `Encounter_doctorProfileId_idx`(`doctorProfileId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ClinicalNote` (
    `id` VARCHAR(191) NOT NULL,
    `encounterId` VARCHAR(191) NULL,
    `admissionId` VARCHAR(191) NULL,
    `patientId` VARCHAR(191) NOT NULL,
    `type` ENUM('ADMISSION', 'PROGRESS', 'CONSULT', 'OPD_NOTE', 'PROCEDURE', 'NURSING', 'DISCHARGE') NOT NULL DEFAULT 'PROGRESS',
    `status` ENUM('DRAFT', 'SIGNED', 'AMENDED') NOT NULL DEFAULT 'DRAFT',
    `title` VARCHAR(191) NULL,
    `body` TEXT NOT NULL,
    `authorId` VARCHAR(191) NULL,
    `signedById` VARCHAR(191) NULL,
    `signedAt` DATETIME(3) NULL,
    `amendedFromId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ClinicalNote_encounterId_createdAt_idx`(`encounterId`, `createdAt`),
    INDEX `ClinicalNote_patientId_createdAt_idx`(`patientId`, `createdAt`),
    INDEX `ClinicalNote_admissionId_idx`(`admissionId`),
    INDEX `ClinicalNote_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Diagnosis` (
    `id` VARCHAR(191) NOT NULL,
    `encounterId` VARCHAR(191) NULL,
    `admissionId` VARCHAR(191) NULL,
    `patientId` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NULL,
    `description` VARCHAR(191) NOT NULL,
    `type` ENUM('PRIMARY', 'SECONDARY', 'DIFFERENTIAL') NOT NULL DEFAULT 'PRIMARY',
    `certainty` ENUM('CONFIRMED', 'SUSPECTED', 'RULED_OUT') NOT NULL DEFAULT 'CONFIRMED',
    `diagnosedById` VARCHAR(191) NULL,
    `diagnosedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `resolvedAt` DATETIME(3) NULL,
    `notes` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Diagnosis_patientId_diagnosedAt_idx`(`patientId`, `diagnosedAt`),
    INDEX `Diagnosis_encounterId_idx`(`encounterId`),
    INDEX `Diagnosis_admissionId_idx`(`admissionId`),
    INDEX `Diagnosis_admissionId_type_idx`(`admissionId`, `type`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `VitalSigns` (
    `id` VARCHAR(191) NOT NULL,
    `patientId` VARCHAR(191) NOT NULL,
    `encounterId` VARCHAR(191) NULL,
    `admissionId` VARCHAR(191) NULL,
    `recordedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `recordedById` VARCHAR(191) NULL,
    `temperatureC` DECIMAL(4, 1) NULL,
    `pulse` INTEGER NULL,
    `respRate` INTEGER NULL,
    `systolic` INTEGER NULL,
    `diastolic` INTEGER NULL,
    `spo2` INTEGER NULL,
    `weightKg` DECIMAL(5, 2) NULL,
    `heightCm` DECIMAL(5, 2) NULL,
    `painScore` INTEGER NULL,
    `randomGlucose` DECIMAL(5, 1) NULL,
    `notes` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `VitalSigns_patientId_recordedAt_idx`(`patientId`, `recordedAt`),
    INDEX `VitalSigns_admissionId_recordedAt_idx`(`admissionId`, `recordedAt`),
    INDEX `VitalSigns_encounterId_idx`(`encounterId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ClinicalOrder` (
    `id` VARCHAR(191) NOT NULL,
    `orderNo` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `facilityId` VARCHAR(191) NOT NULL,
    `patientId` VARCHAR(191) NOT NULL,
    `encounterId` VARCHAR(191) NULL,
    `admissionId` VARCHAR(191) NULL,
    `type` ENUM('LAB', 'RADIOLOGY', 'PHARMACY', 'PROCEDURE', 'DIET', 'NURSING') NOT NULL DEFAULT 'LAB',
    `priority` ENUM('ROUTINE', 'URGENT', 'STAT') NOT NULL DEFAULT 'ROUTINE',
    `status` ENUM('DRAFT', 'ORDERED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'ORDERED',
    `summary` VARCHAR(191) NOT NULL,
    `details` TEXT NULL,
    `orderedById` VARCHAR(191) NULL,
    `orderedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `startedAt` DATETIME(3) NULL,
    `completedAt` DATETIME(3) NULL,
    `cancelledAt` DATETIME(3) NULL,
    `cancelReason` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ClinicalOrder_orderNo_key`(`orderNo`),
    INDEX `ClinicalOrder_patientId_orderedAt_idx`(`patientId`, `orderedAt`),
    INDEX `ClinicalOrder_status_priority_idx`(`status`, `priority`),
    INDEX `ClinicalOrder_encounterId_idx`(`encounterId`),
    INDEX `ClinicalOrder_admissionId_idx`(`admissionId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Ward` ADD CONSTRAINT `Ward_facilityId_fkey` FOREIGN KEY (`facilityId`) REFERENCES `Facility`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Ward` ADD CONSTRAINT `Ward_departmentId_fkey` FOREIGN KEY (`departmentId`) REFERENCES `Department`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Bed` ADD CONSTRAINT `Bed_wardId_fkey` FOREIGN KEY (`wardId`) REFERENCES `Ward`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BedAssignment` ADD CONSTRAINT `BedAssignment_bedId_fkey` FOREIGN KEY (`bedId`) REFERENCES `Bed`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BedAssignment` ADD CONSTRAINT `BedAssignment_admissionId_fkey` FOREIGN KEY (`admissionId`) REFERENCES `Admission`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BedAssignment` ADD CONSTRAINT `BedAssignment_patientId_fkey` FOREIGN KEY (`patientId`) REFERENCES `Patient`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BedAssignment` ADD CONSTRAINT `BedAssignment_assignedById_fkey` FOREIGN KEY (`assignedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Admission` ADD CONSTRAINT `Admission_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Admission` ADD CONSTRAINT `Admission_facilityId_fkey` FOREIGN KEY (`facilityId`) REFERENCES `Facility`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Admission` ADD CONSTRAINT `Admission_patientId_fkey` FOREIGN KEY (`patientId`) REFERENCES `Patient`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Admission` ADD CONSTRAINT `Admission_departmentId_fkey` FOREIGN KEY (`departmentId`) REFERENCES `Department`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Admission` ADD CONSTRAINT `Admission_wardId_fkey` FOREIGN KEY (`wardId`) REFERENCES `Ward`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Admission` ADD CONSTRAINT `Admission_bedId_fkey` FOREIGN KEY (`bedId`) REFERENCES `Bed`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Admission` ADD CONSTRAINT `Admission_admittingDoctorId_fkey` FOREIGN KEY (`admittingDoctorId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Admission` ADD CONSTRAINT `Admission_dischargedById_fkey` FOREIGN KEY (`dischargedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Admission` ADD CONSTRAINT `Admission_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Encounter` ADD CONSTRAINT `Encounter_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Encounter` ADD CONSTRAINT `Encounter_facilityId_fkey` FOREIGN KEY (`facilityId`) REFERENCES `Facility`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Encounter` ADD CONSTRAINT `Encounter_patientId_fkey` FOREIGN KEY (`patientId`) REFERENCES `Patient`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Encounter` ADD CONSTRAINT `Encounter_doctorProfileId_fkey` FOREIGN KEY (`doctorProfileId`) REFERENCES `DoctorProfile`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Encounter` ADD CONSTRAINT `Encounter_departmentId_fkey` FOREIGN KEY (`departmentId`) REFERENCES `Department`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Encounter` ADD CONSTRAINT `Encounter_appointmentId_fkey` FOREIGN KEY (`appointmentId`) REFERENCES `Appointment`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Encounter` ADD CONSTRAINT `Encounter_admissionId_fkey` FOREIGN KEY (`admissionId`) REFERENCES `Admission`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Encounter` ADD CONSTRAINT `Encounter_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClinicalNote` ADD CONSTRAINT `ClinicalNote_encounterId_fkey` FOREIGN KEY (`encounterId`) REFERENCES `Encounter`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClinicalNote` ADD CONSTRAINT `ClinicalNote_admissionId_fkey` FOREIGN KEY (`admissionId`) REFERENCES `Admission`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClinicalNote` ADD CONSTRAINT `ClinicalNote_patientId_fkey` FOREIGN KEY (`patientId`) REFERENCES `Patient`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClinicalNote` ADD CONSTRAINT `ClinicalNote_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClinicalNote` ADD CONSTRAINT `ClinicalNote_signedById_fkey` FOREIGN KEY (`signedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClinicalNote` ADD CONSTRAINT `ClinicalNote_amendedFromId_fkey` FOREIGN KEY (`amendedFromId`) REFERENCES `ClinicalNote`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Diagnosis` ADD CONSTRAINT `Diagnosis_encounterId_fkey` FOREIGN KEY (`encounterId`) REFERENCES `Encounter`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Diagnosis` ADD CONSTRAINT `Diagnosis_admissionId_fkey` FOREIGN KEY (`admissionId`) REFERENCES `Admission`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Diagnosis` ADD CONSTRAINT `Diagnosis_patientId_fkey` FOREIGN KEY (`patientId`) REFERENCES `Patient`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Diagnosis` ADD CONSTRAINT `Diagnosis_diagnosedById_fkey` FOREIGN KEY (`diagnosedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VitalSigns` ADD CONSTRAINT `VitalSigns_patientId_fkey` FOREIGN KEY (`patientId`) REFERENCES `Patient`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VitalSigns` ADD CONSTRAINT `VitalSigns_encounterId_fkey` FOREIGN KEY (`encounterId`) REFERENCES `Encounter`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VitalSigns` ADD CONSTRAINT `VitalSigns_admissionId_fkey` FOREIGN KEY (`admissionId`) REFERENCES `Admission`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `VitalSigns` ADD CONSTRAINT `VitalSigns_recordedById_fkey` FOREIGN KEY (`recordedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClinicalOrder` ADD CONSTRAINT `ClinicalOrder_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClinicalOrder` ADD CONSTRAINT `ClinicalOrder_facilityId_fkey` FOREIGN KEY (`facilityId`) REFERENCES `Facility`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClinicalOrder` ADD CONSTRAINT `ClinicalOrder_patientId_fkey` FOREIGN KEY (`patientId`) REFERENCES `Patient`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClinicalOrder` ADD CONSTRAINT `ClinicalOrder_encounterId_fkey` FOREIGN KEY (`encounterId`) REFERENCES `Encounter`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClinicalOrder` ADD CONSTRAINT `ClinicalOrder_admissionId_fkey` FOREIGN KEY (`admissionId`) REFERENCES `Admission`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClinicalOrder` ADD CONSTRAINT `ClinicalOrder_orderedById_fkey` FOREIGN KEY (`orderedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
