import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiQuery, ApiTags } from '@nestjs/swagger';
import { MenuService } from './menu.service';

@ApiTags('Menu')
@Controller('menu')
export class MenuController {
  constructor(private readonly menuService: MenuService) {}

  @Get('today')
  getTodayMenu() {
    return this.menuService.getTodayMenu();
  }

  @Get('items')
  @ApiQuery({ name: 'category', required: false })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'dietary', required: false })
  listItems(
    @Query('category') category?: string,
    @Query('search') search?: string,
    @Query('dietary') dietary?: string,
  ) {
    return this.menuService.listItems({ category, search, dietary });
  }

  @Get('items/:id')
  getItem(@Param('id') id: string) {
    return this.menuService.getItemById(id);
  }

  @Get('items/:id/modifiers')
  getItemModifiers(@Param('id') id: string) {
    return this.menuService.getItemModifiers(id);
  }
}
