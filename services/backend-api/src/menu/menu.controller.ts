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

  @Get('popular')
  @ApiQuery({ name: 'limit', required: false })
  getPopularDishes(@Query('limit') limit?: string) {
    const parsedLimit = limit ? Number(limit) : 5;
    return this.menuService.getPopularDishes(Number.isFinite(parsedLimit) ? parsedLimit : 5);
  }

  @Get('promotions')
  getActivePromotions() {
    return this.menuService.getActivePromotions();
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

  @Get('items/:id/pairings')
  getMealPairings(@Param('id') id: string) {
    return this.menuService.getMealPairings(id);
  }
}
