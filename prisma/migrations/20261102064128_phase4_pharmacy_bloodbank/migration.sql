-- CreateTable
CREATE TABLE `Drug` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `genericName` VARCHAR(191) NULL,
    `brandName` VARCHAR(191) NULL,
    `form` ENUM('TABLET', 'CAPSULE', 'SYRUP', 'SUSPENSION', 'INJECTION', 'INHALER', 'OINTMENT', 'DROPS', 'SUPPOSITORY', 'PATCH', 'SACHET', 'OTHER') NOT NULL DEFAULT 'TABLET',
    `strength` VARCHAR(191) NULL,
    `unit` VARCHAR(191) NOT NULL DEFAULT 'unit',
    `schedule` ENUM('OTC', 'H', 'H1', 'X') NOT NULL DEFAULT 'H',
    `isControlled` BOOLEAN NOT NULL DEFAULT false,
    `gstRate` DECIMAL(5, 2) NOT NULL DEFAULT 12,
    `hsnCode` VARCHAR(191) NULL,
    `storage` VARCHAR(191) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Drug_organizationId_name_idx`(`organizationId`, `name`),
    INDEX `Drug_organizationId_genericName_idx`(`organizationId`, `genericName`),
    INDEX `Drug_isActive_idx`(`isActive`),
    UNIQUE INDEX `Drug_organizationId_code_key`(`organizationId`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DrugBatch` (
    `id` VARCHAR(191) NOT NULL,
    `drugId` VARCHAR(191) NOT NULL,
    `batchNo` VARCHAR(191) NOT NULL,
    `expiryDate` DATETIME(3) NOT NULL,
    `receivedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `mrp` DECIMAL(10, 2) NOT NULL,
    `purchaseRate` DECIMAL(10, 2) NOT NULL,
    `quantity` INTEGER NOT NULL DEFAULT 0,
    `location` VARCHAR(191) NULL,
    `supplierName` VARCHAR(191) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `DrugBatch_drugId_expiryDate_idx`(`drugId`, `expiryDate`),
    INDEX `DrugBatch_expiryDate_idx`(`expiryDate`),
    UNIQUE INDEX `DrugBatch_drugId_batchNo_key`(`drugId`, `batchNo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `StockMovement` (
    `id` VARCHAR(191) NOT NULL,
    `drugId` VARCHAR(191) NOT NULL,
    `batchId` VARCHAR(191) NULL,
    `type` ENUM('OPENING', 'RECEIPT', 'ISSUE', 'RETURN', 'ADJUSTMENT', 'DISPOSAL') NOT NULL,
    `quantity` INTEGER NOT NULL,
    `balanceAfter` INTEGER NOT NULL,
    `referenceType` VARCHAR(191) NULL,
    `referenceId` VARCHAR(191) NULL,
    `notes` TEXT NULL,
    `performedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `StockMovement_drugId_createdAt_idx`(`drugId`, `createdAt`),
    INDEX `StockMovement_batchId_idx`(`batchId`),
    INDEX `StockMovement_type_idx`(`type`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Prescription` (
    `id` VARCHAR(191) NOT NULL,
    `prescriptionNo` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `facilityId` VARCHAR(191) NOT NULL,
    `patientId` VARCHAR(191) NOT NULL,
    `encounterId` VARCHAR(191) NULL,
    `admissionId` VARCHAR(191) NULL,
    `doctorProfileId` VARCHAR(191) NULL,
    `prescribedById` VARCHAR(191) NULL,
    `createdById` VARCHAR(191) NULL,
    `status` ENUM('PRESCRIBED', 'PARTIALLY_DISPENSED', 'DISPENSED', 'CANCELLED') NOT NULL DEFAULT 'PRESCRIBED',
    `notes` TEXT NULL,
    `prescribedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Prescription_prescriptionNo_key`(`prescriptionNo`),
    INDEX `Prescription_patientId_prescribedAt_idx`(`patientId`, `prescribedAt`),
    INDEX `Prescription_status_idx`(`status`),
    INDEX `Prescription_encounterId_idx`(`encounterId`),
    INDEX `Prescription_admissionId_idx`(`admissionId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PrescriptionItem` (
    `id` VARCHAR(191) NOT NULL,
    `prescriptionId` VARCHAR(191) NOT NULL,
    `drugId` VARCHAR(191) NOT NULL,
    `drugName` VARCHAR(191) NOT NULL,
    `strength` VARCHAR(191) NULL,
    `form` ENUM('TABLET', 'CAPSULE', 'SYRUP', 'SUSPENSION', 'INJECTION', 'INHALER', 'OINTMENT', 'DROPS', 'SUPPOSITORY', 'PATCH', 'SACHET', 'OTHER') NOT NULL DEFAULT 'TABLET',
    `dose` VARCHAR(191) NOT NULL,
    `route` ENUM('ORAL', 'IV', 'IM', 'SC', 'TOPICAL', 'INHALATION', 'RECTAL', 'NASAL', 'OPHTHALMIC', 'OTHER') NOT NULL DEFAULT 'ORAL',
    `frequency` VARCHAR(191) NOT NULL,
    `durationDays` INTEGER NOT NULL DEFAULT 1,
    `quantity` INTEGER NOT NULL,
    `instructions` TEXT NULL,
    `isControlled` BOOLEAN NOT NULL DEFAULT false,
    `dispensedQuantity` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `PrescriptionItem_prescriptionId_idx`(`prescriptionId`),
    INDEX `PrescriptionItem_drugId_idx`(`drugId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Dispense` (
    `id` VARCHAR(191) NOT NULL,
    `dispenseNo` VARCHAR(191) NOT NULL,
    `facilityId` VARCHAR(191) NOT NULL,
    `prescriptionId` VARCHAR(191) NOT NULL,
    `patientId` VARCHAR(191) NOT NULL,
    `dispensedById` VARCHAR(191) NULL,
    `status` ENUM('COMPLETED', 'PARTIALLY_RETURNED', 'RETURNED') NOT NULL DEFAULT 'COMPLETED',
    `amount` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `chargeStatus` ENUM('PENDING', 'CHARGED', 'WAIVED') NOT NULL DEFAULT 'PENDING',
    `notes` TEXT NULL,
    `dispensedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Dispense_dispenseNo_key`(`dispenseNo`),
    INDEX `Dispense_prescriptionId_idx`(`prescriptionId`),
    INDEX `Dispense_patientId_dispensedAt_idx`(`patientId`, `dispensedAt`),
    INDEX `Dispense_chargeStatus_idx`(`chargeStatus`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DispenseItem` (
    `id` VARCHAR(191) NOT NULL,
    `dispenseId` VARCHAR(191) NOT NULL,
    `prescriptionItemId` VARCHAR(191) NOT NULL,
    `drugId` VARCHAR(191) NOT NULL,
    `batchId` VARCHAR(191) NOT NULL,
    `quantity` INTEGER NOT NULL,
    `returnedQuantity` INTEGER NOT NULL DEFAULT 0,
    `mrp` DECIMAL(10, 2) NOT NULL,
    `amount` DECIMAL(12, 2) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `DispenseItem_dispenseId_idx`(`dispenseId`),
    INDEX `DispenseItem_batchId_idx`(`batchId`),
    INDEX `DispenseItem_prescriptionItemId_idx`(`prescriptionItemId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `BloodDonor` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `facilityId` VARCHAR(191) NOT NULL,
    `donorNo` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `phone` VARCHAR(191) NULL,
    `gender` ENUM('MALE', 'FEMALE', 'OTHER', 'UNDISCLOSED') NOT NULL DEFAULT 'MALE',
    `dateOfBirth` DATETIME(3) NULL,
    `bloodGroup` ENUM('A_POSITIVE', 'A_NEGATIVE', 'B_POSITIVE', 'B_NEGATIVE', 'AB_POSITIVE', 'AB_NEGATIVE', 'O_POSITIVE', 'O_NEGATIVE', 'UNKNOWN') NOT NULL,
    `donorType` ENUM('VOLUNTARY', 'REPLACEMENT', 'AUTOLOGOUS', 'APHERESIS') NOT NULL DEFAULT 'VOLUNTARY',
    `status` ENUM('ACTIVE', 'DEFERRED', 'BLOCKED') NOT NULL DEFAULT 'ACTIVE',
    `lastDonationAt` DATETIME(3) NULL,
    `notes` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `BloodDonor_donorNo_key`(`donorNo`),
    INDEX `BloodDonor_organizationId_bloodGroup_idx`(`organizationId`, `bloodGroup`),
    INDEX `BloodDonor_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `BloodUnit` (
    `id` VARCHAR(191) NOT NULL,
    `unitNo` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `facilityId` VARCHAR(191) NOT NULL,
    `donorId` VARCHAR(191) NULL,
    `bloodGroup` ENUM('A_POSITIVE', 'A_NEGATIVE', 'B_POSITIVE', 'B_NEGATIVE', 'AB_POSITIVE', 'AB_NEGATIVE', 'O_POSITIVE', 'O_NEGATIVE', 'UNKNOWN') NOT NULL,
    `component` ENUM('WHOLE_BLOOD', 'PRBC', 'FFP', 'PLATELETS', 'CRYOPRECIPITATE') NOT NULL DEFAULT 'PRBC',
    `volumeMl` INTEGER NOT NULL DEFAULT 350,
    `collectedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `expiresAt` DATETIME(3) NOT NULL,
    `storageLocation` VARCHAR(191) NULL,
    `status` ENUM('AVAILABLE', 'RESERVED', 'ISSUED', 'TRANSFUSED', 'DISCARDED', 'EXPIRED') NOT NULL DEFAULT 'AVAILABLE',
    `hiv` ENUM('PENDING', 'NEGATIVE', 'POSITIVE') NOT NULL DEFAULT 'PENDING',
    `hbv` ENUM('PENDING', 'NEGATIVE', 'POSITIVE') NOT NULL DEFAULT 'PENDING',
    `hcv` ENUM('PENDING', 'NEGATIVE', 'POSITIVE') NOT NULL DEFAULT 'PENDING',
    `vdrl` ENUM('PENDING', 'NEGATIVE', 'POSITIVE') NOT NULL DEFAULT 'PENDING',
    `malaria` ENUM('PENDING', 'NEGATIVE', 'POSITIVE') NOT NULL DEFAULT 'PENDING',
    `screenedAt` DATETIME(3) NULL,
    `screenedById` VARCHAR(191) NULL,
    `notes` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `BloodUnit_unitNo_key`(`unitNo`),
    INDEX `BloodUnit_organizationId_bloodGroup_component_status_idx`(`organizationId`, `bloodGroup`, `component`, `status`),
    INDEX `BloodUnit_expiresAt_idx`(`expiresAt`),
    INDEX `BloodUnit_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `TransfusionRequest` (
    `id` VARCHAR(191) NOT NULL,
    `requestNo` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `facilityId` VARCHAR(191) NOT NULL,
    `patientId` VARCHAR(191) NOT NULL,
    `encounterId` VARCHAR(191) NULL,
    `admissionId` VARCHAR(191) NULL,
    `bloodGroup` ENUM('A_POSITIVE', 'A_NEGATIVE', 'B_POSITIVE', 'B_NEGATIVE', 'AB_POSITIVE', 'AB_NEGATIVE', 'O_POSITIVE', 'O_NEGATIVE', 'UNKNOWN') NOT NULL,
    `component` ENUM('WHOLE_BLOOD', 'PRBC', 'FFP', 'PLATELETS', 'CRYOPRECIPITATE') NOT NULL DEFAULT 'PRBC',
    `unitsRequested` INTEGER NOT NULL DEFAULT 1,
    `urgency` ENUM('ROUTINE', 'URGENT', 'EMERGENCY') NOT NULL DEFAULT 'ROUTINE',
    `indication` TEXT NULL,
    `haemoglobin` DECIMAL(4, 1) NULL,
    `status` ENUM('REQUESTED', 'CROSSMATCHED', 'RESERVED', 'ISSUED', 'TRANSFUSED', 'CANCELLED') NOT NULL DEFAULT 'REQUESTED',
    `requestedById` VARCHAR(191) NULL,
    `requestedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `TransfusionRequest_requestNo_key`(`requestNo`),
    INDEX `TransfusionRequest_patientId_requestedAt_idx`(`patientId`, `requestedAt`),
    INDEX `TransfusionRequest_status_idx`(`status`),
    INDEX `TransfusionRequest_facilityId_urgency_idx`(`facilityId`, `urgency`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CrossMatch` (
    `id` VARCHAR(191) NOT NULL,
    `requestId` VARCHAR(191) NOT NULL,
    `unitId` VARCHAR(191) NOT NULL,
    `status` ENUM('PENDING', 'COMPATIBLE', 'INCOMPATIBLE', 'RELEASED') NOT NULL DEFAULT 'PENDING',
    `method` VARCHAR(191) NULL,
    `notes` TEXT NULL,
    `crossmatchedAt` DATETIME(3) NULL,
    `crossmatchedById` VARCHAR(191) NULL,
    `releasedAt` DATETIME(3) NULL,
    `releasedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CrossMatch_unitId_idx`(`unitId`),
    INDEX `CrossMatch_status_idx`(`status`),
    UNIQUE INDEX `CrossMatch_requestId_unitId_key`(`requestId`, `unitId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Drug` ADD CONSTRAINT `Drug_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DrugBatch` ADD CONSTRAINT `DrugBatch_drugId_fkey` FOREIGN KEY (`drugId`) REFERENCES `Drug`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StockMovement` ADD CONSTRAINT `StockMovement_drugId_fkey` FOREIGN KEY (`drugId`) REFERENCES `Drug`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StockMovement` ADD CONSTRAINT `StockMovement_batchId_fkey` FOREIGN KEY (`batchId`) REFERENCES `DrugBatch`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StockMovement` ADD CONSTRAINT `StockMovement_performedById_fkey` FOREIGN KEY (`performedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Prescription` ADD CONSTRAINT `Prescription_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Prescription` ADD CONSTRAINT `Prescription_facilityId_fkey` FOREIGN KEY (`facilityId`) REFERENCES `Facility`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Prescription` ADD CONSTRAINT `Prescription_patientId_fkey` FOREIGN KEY (`patientId`) REFERENCES `Patient`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Prescription` ADD CONSTRAINT `Prescription_encounterId_fkey` FOREIGN KEY (`encounterId`) REFERENCES `Encounter`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Prescription` ADD CONSTRAINT `Prescription_admissionId_fkey` FOREIGN KEY (`admissionId`) REFERENCES `Admission`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Prescription` ADD CONSTRAINT `Prescription_doctorProfileId_fkey` FOREIGN KEY (`doctorProfileId`) REFERENCES `DoctorProfile`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Prescription` ADD CONSTRAINT `Prescription_prescribedById_fkey` FOREIGN KEY (`prescribedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Prescription` ADD CONSTRAINT `Prescription_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PrescriptionItem` ADD CONSTRAINT `PrescriptionItem_prescriptionId_fkey` FOREIGN KEY (`prescriptionId`) REFERENCES `Prescription`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PrescriptionItem` ADD CONSTRAINT `PrescriptionItem_drugId_fkey` FOREIGN KEY (`drugId`) REFERENCES `Drug`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Dispense` ADD CONSTRAINT `Dispense_facilityId_fkey` FOREIGN KEY (`facilityId`) REFERENCES `Facility`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Dispense` ADD CONSTRAINT `Dispense_prescriptionId_fkey` FOREIGN KEY (`prescriptionId`) REFERENCES `Prescription`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Dispense` ADD CONSTRAINT `Dispense_patientId_fkey` FOREIGN KEY (`patientId`) REFERENCES `Patient`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Dispense` ADD CONSTRAINT `Dispense_dispensedById_fkey` FOREIGN KEY (`dispensedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DispenseItem` ADD CONSTRAINT `DispenseItem_dispenseId_fkey` FOREIGN KEY (`dispenseId`) REFERENCES `Dispense`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DispenseItem` ADD CONSTRAINT `DispenseItem_prescriptionItemId_fkey` FOREIGN KEY (`prescriptionItemId`) REFERENCES `PrescriptionItem`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DispenseItem` ADD CONSTRAINT `DispenseItem_drugId_fkey` FOREIGN KEY (`drugId`) REFERENCES `Drug`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DispenseItem` ADD CONSTRAINT `DispenseItem_batchId_fkey` FOREIGN KEY (`batchId`) REFERENCES `DrugBatch`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BloodDonor` ADD CONSTRAINT `BloodDonor_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BloodDonor` ADD CONSTRAINT `BloodDonor_facilityId_fkey` FOREIGN KEY (`facilityId`) REFERENCES `Facility`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BloodUnit` ADD CONSTRAINT `BloodUnit_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BloodUnit` ADD CONSTRAINT `BloodUnit_facilityId_fkey` FOREIGN KEY (`facilityId`) REFERENCES `Facility`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BloodUnit` ADD CONSTRAINT `BloodUnit_donorId_fkey` FOREIGN KEY (`donorId`) REFERENCES `BloodDonor`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BloodUnit` ADD CONSTRAINT `BloodUnit_screenedById_fkey` FOREIGN KEY (`screenedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TransfusionRequest` ADD CONSTRAINT `TransfusionRequest_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TransfusionRequest` ADD CONSTRAINT `TransfusionRequest_facilityId_fkey` FOREIGN KEY (`facilityId`) REFERENCES `Facility`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TransfusionRequest` ADD CONSTRAINT `TransfusionRequest_patientId_fkey` FOREIGN KEY (`patientId`) REFERENCES `Patient`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TransfusionRequest` ADD CONSTRAINT `TransfusionRequest_encounterId_fkey` FOREIGN KEY (`encounterId`) REFERENCES `Encounter`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TransfusionRequest` ADD CONSTRAINT `TransfusionRequest_admissionId_fkey` FOREIGN KEY (`admissionId`) REFERENCES `Admission`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TransfusionRequest` ADD CONSTRAINT `TransfusionRequest_requestedById_fkey` FOREIGN KEY (`requestedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CrossMatch` ADD CONSTRAINT `CrossMatch_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `TransfusionRequest`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CrossMatch` ADD CONSTRAINT `CrossMatch_unitId_fkey` FOREIGN KEY (`unitId`) REFERENCES `BloodUnit`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CrossMatch` ADD CONSTRAINT `CrossMatch_crossmatchedById_fkey` FOREIGN KEY (`crossmatchedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CrossMatch` ADD CONSTRAINT `CrossMatch_releasedById_fkey` FOREIGN KEY (`releasedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
