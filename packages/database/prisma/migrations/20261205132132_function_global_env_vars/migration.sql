-- CreateTable
CREATE TABLE "code_function_global_env_var" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "valueEncrypted" TEXT NOT NULL,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "code_function_global_env_var_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "code_function_global_env_var_organizationId_name_key" ON "code_function_global_env_var"("organizationId", "name");

-- AddForeignKey
ALTER TABLE "code_function_global_env_var" ADD CONSTRAINT "code_function_global_env_var_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
