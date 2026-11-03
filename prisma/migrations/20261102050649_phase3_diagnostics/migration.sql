-- CreateTable
CREATE TABLE `LabTest` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `category` ENUM('HAEMATOLOGY', 'BIOCHEMISTRY', 'MICROBIOLOGY', 'SEROLOGY', 'URINALYSIS', 'HISTOPATHOLOGY', 'MOLECULAR', 'OTHER') NOT NULL DEFAULT 'BIOCHEMISTRY',
    `specimen` ENUM('BLOOD', 'SERUM', 'PLASMA', 'URINE', 'STOOL', 'SPUTUM', 'SWAB', 'CSF', 'TISSUE', 'OTHER') NOT NULL DEFAULT 'BLOOD',
    `resultKind` ENUM('NUMERIC', 'TEXT') NOT NULL DEFAULT 'NUMERIC',
    `unit` VARCHAR(191) NULL,
    `refLow` DECIMAL(10, 3) NULL,
    `refHigh` DECIMAL(10, 3) NULL,
    `refText` VARCHAR(191) NULL,
    `criticalLow` DECIMAL(10, 3) NULL,
    `criticalHigh` DECIMAL(10, 3) NULL,
    `price` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `tatHours` INTEGER NOT NULL DEFAULT 24,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `LabTest_organizationId_category_idx`(`organizationId`, `category`),
    INDEX `LabTest_isActive_idx`(`isActive`),
    UNIQUE INDEX `LabTest_organizationId_code_key`(`organizationId`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `LabOrderItem` (
    `id` VARCHAR(191) NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `labTestId` VARCHAR(191) NULL,
    `testCode` VARCHAR(191) NOT NULL,
    `testName` VARCHAR(191) NOT NULL,
    `category` ENUM('HAEMATOLOGY', 'BIOCHEMISTRY', 'MICROBIOLOGY', 'SEROLOGY', 'URINALYSIS', 'HISTOPATHOLOGY', 'MOLECULAR', 'OTHER') NOT NULL DEFAULT 'BIOCHEMISTRY',
    `specimen` ENUM('BLOOD', 'SERUM', 'PLASMA', 'URINE', 'STOOL', 'SPUTUM', 'SWAB', 'CSF', 'TISSUE', 'OTHER') NOT NULL DEFAULT 'BLOOD',
    `resultKind` ENUM('NUMERIC', 'TEXT') NOT NULL DEFAULT 'NUMERIC',
    `unit` VARCHAR(191) NULL,
    `refLow` DECIMAL(10, 3) NULL,
    `refHigh` DECIMAL(10, 3) NULL,
    `refText` VARCHAR(191) NULL,
    `criticalLow` DECIMAL(10, 3) NULL,
    `criticalHigh` DECIMAL(10, 3) NULL,
    `status` ENUM('ORDERED', 'COLLECTED', 'IN_PROGRESS', 'RESULTED', 'VERIFIED', 'CANCELLED') NOT NULL DEFAULT 'ORDERED',
    `sampleId` VARCHAR(191) NULL,
    `value` DECIMAL(12, 3) NULL,
    `valueText` VARCHAR(191) NULL,
    `flag` ENUM('NORMAL', 'LOW', 'HIGH', 'CRITICAL_LOW', 'CRITICAL_HIGH', 'ABNORMAL') NULL,
    `remarks` TEXT NULL,
    `resultedAt` DATETIME(3) NULL,
    `resultedById` VARCHAR(191) NULL,
    `verifiedAt` DATETIME(3) NULL,
    `verifiedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `LabOrderItem_orderId_idx`(`orderId`),
    INDEX `LabOrderItem_status_idx`(`status`),
    INDEX `LabOrderItem_sampleId_idx`(`sampleId`),
    INDEX `LabOrderItem_testCode_idx`(`testCode`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `LabSample` (
    `id` VARCHAR(191) NOT NULL,
    `sampleNo` VARCHAR(191) NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `patientId` VARCHAR(191) NOT NULL,
    `specimen` ENUM('BLOOD', 'SERUM', 'PLASMA', 'URINE', 'STOOL', 'SPUTUM', 'SWAB', 'CSF', 'TISSUE', 'OTHER') NOT NULL DEFAULT 'BLOOD',
    `container` VARCHAR(191) NULL,
    `status` ENUM('PENDING', 'COLLECTED', 'RECEIVED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
    `collectedAt` DATETIME(3) NULL,
    `collectedById` VARCHAR(191) NULL,
    `receivedAt` DATETIME(3) NULL,
    `receivedById` VARCHAR(191) NULL,
    `rejectionReason` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `LabSample_sampleNo_key`(`sampleNo`),
    UNIQUE INDEX `LabSample_orderId_key`(`orderId`),
    INDEX `LabSample_orderId_idx`(`orderId`),
    INDEX `LabSample_patientId_collectedAt_idx`(`patientId`, `collectedAt`),
    INDEX `LabSample_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RadiologyExam` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `modality` ENUM('X_RAY', 'CT', 'MRI', 'ULTRASOUND', 'MAMMOGRAPHY', 'FLUOROSCOPY', 'PET_CT', 'DEXA', 'OTHER') NOT NULL DEFAULT 'X_RAY',
    `bodyPart` VARCHAR(191) NULL,
    `preparation` VARCHAR(191) NULL,
    `price` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `tatHours` INTEGER NOT NULL DEFAULT 4,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `RadiologyExam_organizationId_modality_idx`(`organizationId`, `modality`),
    INDEX `RadiologyExam_isActive_idx`(`isActive`),
    UNIQUE INDEX `RadiologyExam_organizationId_code_key`(`organizationId`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RadiologyStudy` (
    `id` VARCHAR(191) NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `examId` VARCHAR(191) NULL,
    `examCode` VARCHAR(191) NOT NULL,
    `examName` VARCHAR(191) NOT NULL,
    `modality` ENUM('X_RAY', 'CT', 'MRI', 'ULTRASOUND', 'MAMMOGRAPHY', 'FLUOROSCOPY', 'PET_CT', 'DEXA', 'OTHER') NOT NULL DEFAULT 'X_RAY',
    `bodyPart` VARCHAR(191) NULL,
    `status` ENUM('REQUESTED', 'SCHEDULED', 'PERFORMED', 'REPORTED', 'VERIFIED', 'CANCELLED') NOT NULL DEFAULT 'REQUESTED',
    `scheduledFor` DATETIME(3) NULL,
    `performedAt` DATETIME(3) NULL,
    `performedById` VARCHAR(191) NULL,
    `clinicalNotes` TEXT NULL,
    `contrastUsed` BOOLEAN NOT NULL DEFAULT false,
    `doseMgy` DECIMAL(10, 3) NULL,
    `findings` TEXT NULL,
    `impression` TEXT NULL,
    `recommendation` TEXT NULL,
    `isCritical` BOOLEAN NOT NULL DEFAULT false,
    `reportedAt` DATETIME(3) NULL,
    `reportedById` VARCHAR(191) NULL,
    `verifiedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `RadiologyStudy_orderId_key`(`orderId`),
    INDEX `RadiologyStudy_status_idx`(`status`),
    INDEX `RadiologyStudy_scheduledFor_idx`(`scheduledFor`),
    INDEX `RadiologyStudy_examId_idx`(`examId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CriticalAlert` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `facilityId` VARCHAR(191) NOT NULL,
    `patientId` VARCHAR(191) NOT NULL,
    `orderId` VARCHAR(191) NULL,
    `labItemId` VARCHAR(191) NULL,
    `studyId` VARCHAR(191) NULL,
    `message` TEXT NOT NULL,
    `status` ENUM('OPEN', 'ACKNOWLEDGED', 'CLOSED') NOT NULL DEFAULT 'OPEN',
    `raisedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `acknowledgedAt` DATETIME(3) NULL,
    `acknowledgedById` VARCHAR(191) NULL,
    `acknowledgement` TEXT NULL,
    `closedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CriticalAlert_status_raisedAt_idx`(`status`, `raisedAt`),
    INDEX `CriticalAlert_patientId_idx`(`patientId`),
    INDEX `CriticalAlert_facilityId_idx`(`facilityId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `LabTest` ADD CONSTRAINT `LabTest_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `LabOrderItem` ADD CONSTRAINT `LabOrderItem_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `ClinicalOrder`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `LabOrderItem` ADD CONSTRAINT `LabOrderItem_labTestId_fkey` FOREIGN KEY (`labTestId`) REFERENCES `LabTest`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `LabOrderItem` ADD CONSTRAINT `LabOrderItem_sampleId_fkey` FOREIGN KEY (`sampleId`) REFERENCES `LabSample`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `LabOrderItem` ADD CONSTRAINT `LabOrderItem_resultedById_fkey` FOREIGN KEY (`resultedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `LabOrderItem` ADD CONSTRAINT `LabOrderItem_verifiedById_fkey` FOREIGN KEY (`verifiedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `LabSample` ADD CONSTRAINT `LabSample_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `ClinicalOrder`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `LabSample` ADD CONSTRAINT `LabSample_patientId_fkey` FOREIGN KEY (`patientId`) REFERENCES `Patient`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `LabSample` ADD CONSTRAINT `LabSample_collectedById_fkey` FOREIGN KEY (`collectedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `LabSample` ADD CONSTRAINT `LabSample_receivedById_fkey` FOREIGN KEY (`receivedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RadiologyExam` ADD CONSTRAINT `RadiologyExam_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RadiologyStudy` ADD CONSTRAINT `RadiologyStudy_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `ClinicalOrder`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RadiologyStudy` ADD CONSTRAINT `RadiologyStudy_examId_fkey` FOREIGN KEY (`examId`) REFERENCES `RadiologyExam`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RadiologyStudy` ADD CONSTRAINT `RadiologyStudy_performedById_fkey` FOREIGN KEY (`performedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RadiologyStudy` ADD CONSTRAINT `RadiologyStudy_reportedById_fkey` FOREIGN KEY (`reportedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CriticalAlert` ADD CONSTRAINT `CriticalAlert_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CriticalAlert` ADD CONSTRAINT `CriticalAlert_facilityId_fkey` FOREIGN KEY (`facilityId`) REFERENCES `Facility`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CriticalAlert` ADD CONSTRAINT `CriticalAlert_patientId_fkey` FOREIGN KEY (`patientId`) REFERENCES `Patient`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CriticalAlert` ADD CONSTRAINT `CriticalAlert_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `ClinicalOrder`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CriticalAlert` ADD CONSTRAINT `CriticalAlert_labItemId_fkey` FOREIGN KEY (`labItemId`) REFERENCES `LabOrderItem`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CriticalAlert` ADD CONSTRAINT `CriticalAlert_studyId_fkey` FOREIGN KEY (`studyId`) REFERENCES `RadiologyStudy`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CriticalAlert` ADD CONSTRAINT `CriticalAlert_acknowledgedById_fkey` FOREIGN KEY (`acknowledgedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
