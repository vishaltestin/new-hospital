-- CreateTable
CREATE TABLE `EmergencyVisit` (
    `id` VARCHAR(191) NOT NULL,
    `erNo` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `facilityId` VARCHAR(191) NOT NULL,
    `patientId` VARCHAR(191) NOT NULL,
    `encounterId` VARCHAR(191) NULL,
    `bayId` VARCHAR(191) NULL,
    `admissionId` VARCHAR(191) NULL,
    `arrivalAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `arrivalMode` ENUM('WALK_IN', 'AMBULANCE', 'POLICE', 'TRANSFER', 'OTHER') NOT NULL DEFAULT 'WALK_IN',
    `chiefComplaint` TEXT NOT NULL,
    `arrivalNote` TEXT NULL,
    `triageLevel` ENUM('RESUSCITATION', 'EMERGENT', 'URGENT', 'LESS_URGENT', 'NON_URGENT') NULL,
    `triagedAt` DATETIME(3) NULL,
    `triagedById` VARCHAR(191) NULL,
    `triageNote` TEXT NULL,
    `esiScore` INTEGER NULL,
    `status` ENUM('WAITING', 'TRIAGED', 'IN_TREATMENT', 'OBSERVATION', 'DISPOSED', 'LEFT_WITHOUT_BEING_SEEN') NOT NULL DEFAULT 'WAITING',
    `attendingId` VARCHAR(191) NULL,
    `disposedAt` DATETIME(3) NULL,
    `disposedById` VARCHAR(191) NULL,
    `disposition` ENUM('ADMITTED', 'DISCHARGED', 'TRANSFERRED', 'DECEASED', 'LEFT_AGAINST_ADVICE') NULL,
    `dispositionNote` TEXT NULL,
    `isMlc` BOOLEAN NOT NULL DEFAULT false,
    `mlcNumber` VARCHAR(191) NULL,
    `policeStation` VARCHAR(191) NULL,
    `createdById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `EmergencyVisit_erNo_key`(`erNo`),
    INDEX `EmergencyVisit_facilityId_status_arrivalAt_idx`(`facilityId`, `status`, `arrivalAt`),
    INDEX `EmergencyVisit_patientId_arrivalAt_idx`(`patientId`, `arrivalAt`),
    INDEX `EmergencyVisit_triageLevel_idx`(`triageLevel`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CriticalCareStay` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `facilityId` VARCHAR(191) NOT NULL,
    `admissionId` VARCHAR(191) NOT NULL,
    `patientId` VARCHAR(191) NOT NULL,
    `bedId` VARCHAR(191) NULL,
    `level` ENUM('ICU', 'HDU', 'CCU', 'NICU', 'PICU') NOT NULL DEFAULT 'ICU',
    `startedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `endedAt` DATETIME(3) NULL,
    `reason` TEXT NOT NULL,
    `ventilated` BOOLEAN NOT NULL DEFAULT false,
    `attendingId` VARCHAR(191) NULL,
    `dailyCharge` DECIMAL(10, 2) NOT NULL DEFAULT 0,
    `createdById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CriticalCareStay_admissionId_startedAt_idx`(`admissionId`, `startedAt`),
    INDEX `CriticalCareStay_bedId_idx`(`bedId`),
    INDEX `CriticalCareStay_endedAt_idx`(`endedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `IcuObservation` (
    `id` VARCHAR(191) NOT NULL,
    `criticalCareStayId` VARCHAR(191) NOT NULL,
    `recordedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `recordedById` VARCHAR(191) NULL,
    `temperatureC` DECIMAL(4, 1) NULL,
    `pulse` INTEGER NULL,
    `respRate` INTEGER NULL,
    `systolic` INTEGER NULL,
    `diastolic` INTEGER NULL,
    `spo2` INTEGER NULL,
    `cvp` INTEGER NULL,
    `urineOutputMl` INTEGER NULL,
    `gcsEye` INTEGER NULL,
    `gcsVerbal` INTEGER NULL,
    `gcsMotor` INTEGER NULL,
    `gcsTotal` INTEGER NULL,
    `rassScore` INTEGER NULL,
    `ventMode` ENUM('ROOM_AIR', 'NASAL_CANNULA', 'FACE_MASK', 'HFNC', 'NIV', 'INVASIVE') NULL,
    `fio2` INTEGER NULL,
    `peep` INTEGER NULL,
    `tidalVolume` INTEGER NULL,
    `ventRate` INTEGER NULL,
    `glucose` INTEGER NULL,
    `painScore` INTEGER NULL,
    `notes` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `IcuObservation_criticalCareStayId_recordedAt_idx`(`criticalCareStayId`, `recordedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `OperationTheatre` (
    `id` VARCHAR(191) NOT NULL,
    `facilityId` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `type` ENUM('GENERAL', 'ORTHOPAEDIC', 'CARDIAC', 'NEURO', 'OBSTETRIC', 'MINOR', 'DAYCARE') NOT NULL DEFAULT 'GENERAL',
    `status` ENUM('AVAILABLE', 'IN_USE', 'CLEANING', 'OUT_OF_SERVICE') NOT NULL DEFAULT 'AVAILABLE',
    `floor` VARCHAR(191) NULL,
    `notes` VARCHAR(191) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `OperationTheatre_facilityId_status_idx`(`facilityId`, `status`),
    UNIQUE INDEX `OperationTheatre_facilityId_code_key`(`facilityId`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SurgicalCase` (
    `id` VARCHAR(191) NOT NULL,
    `caseNo` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `facilityId` VARCHAR(191) NOT NULL,
    `patientId` VARCHAR(191) NOT NULL,
    `encounterId` VARCHAR(191) NULL,
    `admissionId` VARCHAR(191) NULL,
    `theatreId` VARCHAR(191) NULL,
    `procedureName` VARCHAR(191) NOT NULL,
    `procedureCode` VARCHAR(191) NULL,
    `site` VARCHAR(191) NULL,
    `urgency` ENUM('ELECTIVE', 'URGENT', 'EMERGENCY') NOT NULL DEFAULT 'ELECTIVE',
    `status` ENUM('REQUESTED', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'REQUESTED',
    `plannedStart` DATETIME(3) NOT NULL,
    `plannedEnd` DATETIME(3) NULL,
    `actualStart` DATETIME(3) NULL,
    `actualEnd` DATETIME(3) NULL,
    `estimatedMinutes` INTEGER NULL,
    `surgeonId` VARCHAR(191) NULL,
    `anaesthetistId` VARCHAR(191) NULL,
    `scrubNurseId` VARCHAR(191) NULL,
    `circulatingNurseId` VARCHAR(191) NULL,
    `anaesthesiaType` ENUM('GENERAL', 'SPINAL', 'EPIDURAL', 'REGIONAL_BLOCK', 'LOCAL', 'SEDATION', 'NONE') NULL,
    `asaGrade` ENUM('ASA_1', 'ASA_2', 'ASA_3', 'ASA_4', 'ASA_5', 'ASA_6') NULL,
    `bloodReservedUnits` INTEGER NULL,
    `cancellationReason` TEXT NULL,
    `notes` TEXT NULL,
    `createdById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `SurgicalCase_caseNo_key`(`caseNo`),
    INDEX `SurgicalCase_facilityId_status_plannedStart_idx`(`facilityId`, `status`, `plannedStart`),
    INDEX `SurgicalCase_theatreId_plannedStart_idx`(`theatreId`, `plannedStart`),
    INDEX `SurgicalCase_patientId_plannedStart_idx`(`patientId`, `plannedStart`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PreOpChecklist` (
    `id` VARCHAR(191) NOT NULL,
    `caseId` VARCHAR(191) NOT NULL,
    `consentSigned` BOOLEAN NOT NULL DEFAULT false,
    `consentBy` VARCHAR(191) NULL,
    `npoSince` DATETIME(3) NULL,
    `allergiesChecked` BOOLEAN NOT NULL DEFAULT false,
    `siteMarked` BOOLEAN NOT NULL DEFAULT false,
    `bloodArranged` BOOLEAN NOT NULL DEFAULT false,
    `investigationsReviewed` BOOLEAN NOT NULL DEFAULT false,
    `pacDone` BOOLEAN NOT NULL DEFAULT false,
    `asaGrade` ENUM('ASA_1', 'ASA_2', 'ASA_3', 'ASA_4', 'ASA_5', 'ASA_6') NULL,
    `airwayAssessment` VARCHAR(191) NULL,
    `checkedById` VARCHAR(191) NULL,
    `checkedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `notes` TEXT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `PreOpChecklist_caseId_key`(`caseId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `IntraOpRecord` (
    `id` VARCHAR(191) NOT NULL,
    `caseId` VARCHAR(191) NOT NULL,
    `anaesthesiaStart` DATETIME(3) NULL,
    `surgeryStart` DATETIME(3) NULL,
    `surgeryEnd` DATETIME(3) NULL,
    `anaesthesiaEnd` DATETIME(3) NULL,
    `procedurePerformed` TEXT NOT NULL,
    `findings` TEXT NULL,
    `complications` TEXT NULL,
    `bloodLossMl` INTEGER NULL,
    `urineOutputMl` INTEGER NULL,
    `specimens` TEXT NULL,
    `countsCorrect` BOOLEAN NOT NULL DEFAULT true,
    `drains` VARCHAR(191) NULL,
    `implants` VARCHAR(191) NULL,
    `notes` TEXT NULL,
    `recordedById` VARCHAR(191) NULL,
    `recordedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `IntraOpRecord_caseId_key`(`caseId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PostOpRecord` (
    `id` VARCHAR(191) NOT NULL,
    `caseId` VARCHAR(191) NOT NULL,
    `destination` ENUM('WARD', 'HDU', 'ICU', 'DAYCARE', 'DISCHARGE_HOME') NOT NULL DEFAULT 'WARD',
    `aldreteScore` INTEGER NULL,
    `painScore` INTEGER NULL,
    `recoveryMinutes` INTEGER NULL,
    `handoverToId` VARCHAR(191) NULL,
    `notes` TEXT NULL,
    `recordedById` VARCHAR(191) NULL,
    `recordedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `PostOpRecord_caseId_key`(`caseId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `MedicationAdministration` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `facilityId` VARCHAR(191) NOT NULL,
    `patientId` VARCHAR(191) NOT NULL,
    `admissionId` VARCHAR(191) NULL,
    `encounterId` VARCHAR(191) NULL,
    `prescriptionId` VARCHAR(191) NULL,
    `prescriptionItemId` VARCHAR(191) NOT NULL,
    `drugName` VARCHAR(191) NOT NULL,
    `dose` VARCHAR(191) NOT NULL,
    `route` ENUM('ORAL', 'IV', 'IM', 'SC', 'TOPICAL', 'INHALATION', 'RECTAL', 'NASAL', 'OPHTHALMIC', 'OTHER') NOT NULL,
    `scheduledAt` DATETIME(3) NOT NULL,
    `administeredAt` DATETIME(3) NULL,
    `status` ENUM('DUE', 'GIVEN', 'HELD', 'REFUSED', 'MISSED', 'CANCELLED') NOT NULL DEFAULT 'DUE',
    `reason` VARCHAR(191) NULL,
    `batchNo` VARCHAR(191) NULL,
    `witnessId` VARCHAR(191) NULL,
    `administeredById` VARCHAR(191) NULL,
    `notes` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `MedicationAdministration_facilityId_scheduledAt_status_idx`(`facilityId`, `scheduledAt`, `status`),
    INDEX `MedicationAdministration_patientId_scheduledAt_idx`(`patientId`, `scheduledAt`),
    INDEX `MedicationAdministration_admissionId_scheduledAt_idx`(`admissionId`, `scheduledAt`),
    UNIQUE INDEX `MedicationAdministration_prescriptionItemId_scheduledAt_key`(`prescriptionItemId`, `scheduledAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `IntakeOutputEntry` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `facilityId` VARCHAR(191) NOT NULL,
    `patientId` VARCHAR(191) NOT NULL,
    `admissionId` VARCHAR(191) NULL,
    `type` ENUM('INTAKE', 'OUTPUT') NOT NULL,
    `category` VARCHAR(191) NOT NULL,
    `volumeMl` INTEGER NOT NULL,
    `shift` ENUM('MORNING', 'EVENING', 'NIGHT') NOT NULL DEFAULT 'MORNING',
    `recordedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `recordedById` VARCHAR(191) NULL,
    `notes` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `IntakeOutputEntry_facilityId_recordedAt_idx`(`facilityId`, `recordedAt`),
    INDEX `IntakeOutputEntry_patientId_recordedAt_idx`(`patientId`, `recordedAt`),
    INDEX `IntakeOutputEntry_admissionId_recordedAt_idx`(`admissionId`, `recordedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ShiftHandover` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `facilityId` VARCHAR(191) NOT NULL,
    `wardId` VARCHAR(191) NULL,
    `shift` ENUM('MORNING', 'EVENING', 'NIGHT') NOT NULL,
    `handoverAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `fromUserId` VARCHAR(191) NOT NULL,
    `toUserId` VARCHAR(191) NULL,
    `summary` TEXT NOT NULL,
    `sickPatients` TEXT NULL,
    `pendingTasks` TEXT NULL,
    `bedStatusNote` VARCHAR(191) NULL,
    `status` ENUM('DRAFT', 'ACKNOWLEDGED') NOT NULL DEFAULT 'DRAFT',
    `acknowledgedAt` DATETIME(3) NULL,
    `acknowledgedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ShiftHandover_facilityId_shift_handoverAt_idx`(`facilityId`, `shift`, `handoverAt`),
    INDEX `ShiftHandover_wardId_handoverAt_idx`(`wardId`, `handoverAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `EmergencyVisit` ADD CONSTRAINT `EmergencyVisit_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EmergencyVisit` ADD CONSTRAINT `EmergencyVisit_facilityId_fkey` FOREIGN KEY (`facilityId`) REFERENCES `Facility`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EmergencyVisit` ADD CONSTRAINT `EmergencyVisit_patientId_fkey` FOREIGN KEY (`patientId`) REFERENCES `Patient`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EmergencyVisit` ADD CONSTRAINT `EmergencyVisit_encounterId_fkey` FOREIGN KEY (`encounterId`) REFERENCES `Encounter`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EmergencyVisit` ADD CONSTRAINT `EmergencyVisit_bayId_fkey` FOREIGN KEY (`bayId`) REFERENCES `Bed`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EmergencyVisit` ADD CONSTRAINT `EmergencyVisit_admissionId_fkey` FOREIGN KEY (`admissionId`) REFERENCES `Admission`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EmergencyVisit` ADD CONSTRAINT `EmergencyVisit_triagedById_fkey` FOREIGN KEY (`triagedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EmergencyVisit` ADD CONSTRAINT `EmergencyVisit_attendingId_fkey` FOREIGN KEY (`attendingId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EmergencyVisit` ADD CONSTRAINT `EmergencyVisit_disposedById_fkey` FOREIGN KEY (`disposedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EmergencyVisit` ADD CONSTRAINT `EmergencyVisit_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CriticalCareStay` ADD CONSTRAINT `CriticalCareStay_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CriticalCareStay` ADD CONSTRAINT `CriticalCareStay_facilityId_fkey` FOREIGN KEY (`facilityId`) REFERENCES `Facility`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CriticalCareStay` ADD CONSTRAINT `CriticalCareStay_admissionId_fkey` FOREIGN KEY (`admissionId`) REFERENCES `Admission`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CriticalCareStay` ADD CONSTRAINT `CriticalCareStay_patientId_fkey` FOREIGN KEY (`patientId`) REFERENCES `Patient`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CriticalCareStay` ADD CONSTRAINT `CriticalCareStay_bedId_fkey` FOREIGN KEY (`bedId`) REFERENCES `Bed`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CriticalCareStay` ADD CONSTRAINT `CriticalCareStay_attendingId_fkey` FOREIGN KEY (`attendingId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CriticalCareStay` ADD CONSTRAINT `CriticalCareStay_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `IcuObservation` ADD CONSTRAINT `IcuObservation_criticalCareStayId_fkey` FOREIGN KEY (`criticalCareStayId`) REFERENCES `CriticalCareStay`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `IcuObservation` ADD CONSTRAINT `IcuObservation_recordedById_fkey` FOREIGN KEY (`recordedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OperationTheatre` ADD CONSTRAINT `OperationTheatre_facilityId_fkey` FOREIGN KEY (`facilityId`) REFERENCES `Facility`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SurgicalCase` ADD CONSTRAINT `SurgicalCase_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SurgicalCase` ADD CONSTRAINT `SurgicalCase_facilityId_fkey` FOREIGN KEY (`facilityId`) REFERENCES `Facility`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SurgicalCase` ADD CONSTRAINT `SurgicalCase_patientId_fkey` FOREIGN KEY (`patientId`) REFERENCES `Patient`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SurgicalCase` ADD CONSTRAINT `SurgicalCase_encounterId_fkey` FOREIGN KEY (`encounterId`) REFERENCES `Encounter`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SurgicalCase` ADD CONSTRAINT `SurgicalCase_admissionId_fkey` FOREIGN KEY (`admissionId`) REFERENCES `Admission`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SurgicalCase` ADD CONSTRAINT `SurgicalCase_theatreId_fkey` FOREIGN KEY (`theatreId`) REFERENCES `OperationTheatre`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SurgicalCase` ADD CONSTRAINT `SurgicalCase_surgeonId_fkey` FOREIGN KEY (`surgeonId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SurgicalCase` ADD CONSTRAINT `SurgicalCase_anaesthetistId_fkey` FOREIGN KEY (`anaesthetistId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SurgicalCase` ADD CONSTRAINT `SurgicalCase_scrubNurseId_fkey` FOREIGN KEY (`scrubNurseId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SurgicalCase` ADD CONSTRAINT `SurgicalCase_circulatingNurseId_fkey` FOREIGN KEY (`circulatingNurseId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SurgicalCase` ADD CONSTRAINT `SurgicalCase_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PreOpChecklist` ADD CONSTRAINT `PreOpChecklist_caseId_fkey` FOREIGN KEY (`caseId`) REFERENCES `SurgicalCase`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PreOpChecklist` ADD CONSTRAINT `PreOpChecklist_checkedById_fkey` FOREIGN KEY (`checkedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `IntraOpRecord` ADD CONSTRAINT `IntraOpRecord_caseId_fkey` FOREIGN KEY (`caseId`) REFERENCES `SurgicalCase`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `IntraOpRecord` ADD CONSTRAINT `IntraOpRecord_recordedById_fkey` FOREIGN KEY (`recordedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PostOpRecord` ADD CONSTRAINT `PostOpRecord_caseId_fkey` FOREIGN KEY (`caseId`) REFERENCES `SurgicalCase`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PostOpRecord` ADD CONSTRAINT `PostOpRecord_handoverToId_fkey` FOREIGN KEY (`handoverToId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PostOpRecord` ADD CONSTRAINT `PostOpRecord_recordedById_fkey` FOREIGN KEY (`recordedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MedicationAdministration` ADD CONSTRAINT `MedicationAdministration_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MedicationAdministration` ADD CONSTRAINT `MedicationAdministration_facilityId_fkey` FOREIGN KEY (`facilityId`) REFERENCES `Facility`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MedicationAdministration` ADD CONSTRAINT `MedicationAdministration_patientId_fkey` FOREIGN KEY (`patientId`) REFERENCES `Patient`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MedicationAdministration` ADD CONSTRAINT `MedicationAdministration_admissionId_fkey` FOREIGN KEY (`admissionId`) REFERENCES `Admission`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MedicationAdministration` ADD CONSTRAINT `MedicationAdministration_encounterId_fkey` FOREIGN KEY (`encounterId`) REFERENCES `Encounter`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MedicationAdministration` ADD CONSTRAINT `MedicationAdministration_prescriptionItemId_fkey` FOREIGN KEY (`prescriptionItemId`) REFERENCES `PrescriptionItem`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MedicationAdministration` ADD CONSTRAINT `MedicationAdministration_administeredById_fkey` FOREIGN KEY (`administeredById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MedicationAdministration` ADD CONSTRAINT `MedicationAdministration_witnessId_fkey` FOREIGN KEY (`witnessId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `IntakeOutputEntry` ADD CONSTRAINT `IntakeOutputEntry_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `IntakeOutputEntry` ADD CONSTRAINT `IntakeOutputEntry_facilityId_fkey` FOREIGN KEY (`facilityId`) REFERENCES `Facility`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `IntakeOutputEntry` ADD CONSTRAINT `IntakeOutputEntry_patientId_fkey` FOREIGN KEY (`patientId`) REFERENCES `Patient`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `IntakeOutputEntry` ADD CONSTRAINT `IntakeOutputEntry_admissionId_fkey` FOREIGN KEY (`admissionId`) REFERENCES `Admission`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `IntakeOutputEntry` ADD CONSTRAINT `IntakeOutputEntry_recordedById_fkey` FOREIGN KEY (`recordedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShiftHandover` ADD CONSTRAINT `ShiftHandover_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShiftHandover` ADD CONSTRAINT `ShiftHandover_facilityId_fkey` FOREIGN KEY (`facilityId`) REFERENCES `Facility`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShiftHandover` ADD CONSTRAINT `ShiftHandover_wardId_fkey` FOREIGN KEY (`wardId`) REFERENCES `Ward`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShiftHandover` ADD CONSTRAINT `ShiftHandover_fromUserId_fkey` FOREIGN KEY (`fromUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShiftHandover` ADD CONSTRAINT `ShiftHandover_toUserId_fkey` FOREIGN KEY (`toUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ShiftHandover` ADD CONSTRAINT `ShiftHandover_acknowledgedById_fkey` FOREIGN KEY (`acknowledgedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
