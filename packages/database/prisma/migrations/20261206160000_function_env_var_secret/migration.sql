-- AlterTable
ALTER TABLE "code_function_env_var" ADD COLUMN     "secret" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "code_function_global_env_var" ADD COLUMN     "secret" BOOLEAN NOT NULL DEFAULT true;
