import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Permission } from '../../common/constants/permissions';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { FamilyScoped } from '../../common/decorators/family-scoped.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import type { AuthUser } from '../../common/types/auth-request';
import { CategoriesService } from './categories.service';
import {
  ApiCreateCategory,
  ApiGetCategory,
  ApiListCategories,
  ApiUpdateCategory,
} from './docs/categories.docs';
import { CreateCategoryDto } from './dto/create-category.dto';
import { ListCategoriesQueryDto } from './dto/list-categories.query';
import { UpdateCategoryDto } from './dto/update-category.dto';

@ApiTags('Categories')
@ApiBearerAuth()
@FamilyScoped()
@Controller('families/:familyId/categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @RequirePermissions(Permission.CATEGORY_VIEW)
  @ApiListCategories()
  list(
    @Param('familyId', ParseUUIDPipe) familyId: string,
    @Query() query: ListCategoriesQueryDto,
  ) {
    return this.categories.list(familyId, query);
  }

  @Get(':categoryId')
  @RequirePermissions(Permission.CATEGORY_VIEW)
  @ApiGetCategory()
  get(
    @Param('familyId', ParseUUIDPipe) familyId: string,
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
  ) {
    return this.categories.get(familyId, categoryId);
  }

  @Post()
  @RequirePermissions(Permission.CATEGORY_MANAGE)
  @ApiCreateCategory()
  create(
    @Param('familyId', ParseUUIDPipe) familyId: string,
    @Body() dto: CreateCategoryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.categories.create(familyId, user.id, dto);
  }

  @Patch(':categoryId')
  @RequirePermissions(Permission.CATEGORY_MANAGE)
  @ApiUpdateCategory()
  update(
    @Param('familyId', ParseUUIDPipe) familyId: string,
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
    @Body() dto: UpdateCategoryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.categories.update(familyId, categoryId, user.id, dto);
  }
}
